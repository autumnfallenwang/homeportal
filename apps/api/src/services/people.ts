// People, their access and their password links.

import type {
  AccessDefaults,
  AccessEntry,
  FamilyRole,
  PasswordLink,
  Person,
} from "@homeportal/shared";
import { and, asc, eq, inArray, max } from "drizzle-orm";
import { auth } from "../auth.js";
import { config } from "../config.js";
import { type Database, db } from "../db/index.js";
import {
  access,
  accessDefaults,
  accounts,
  apps,
  signInLog,
  users,
  verifications,
} from "../db/schema.js";
import { randomToken } from "./secrets.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Queryable = Database | Tx;

/** An expected refusal, with the sentence the admin sees. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
    this.name = "Refused";
  }
}

/** Postgres' unique_violation. drizzle wraps the driver's error, so the code may be on its cause. */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return (e?.code ?? e?.cause?.code) === "23505";
}

const EMAIL_TAKEN = "Someone else already uses that email.";

export async function listPeople(id?: string): Promise<Person[]> {
  const people = await db
    .select()
    .from(users)
    .where(id ? eq(users.id, id) : undefined)
    .orderBy(asc(users.createdAt));
  if (people.length === 0) return [];
  const ids = people.map((p) => p.id);
  const [entries, passwords, signIns] = await Promise.all([
    db.select().from(access).where(inArray(access.userId, ids)).orderBy(asc(access.appKey)),
    db
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(and(inArray(accounts.userId, ids), eq(accounts.providerId, "credential"))),
    db
      .select({ userId: signInLog.userId, at: max(signInLog.at) })
      .from(signInLog)
      .where(and(inArray(signInLog.userId, ids), eq(signInLog.result, "ok")))
      .groupBy(signInLog.userId),
  ]);
  const withPassword = new Set(passwords.map((p) => p.userId));
  const lastSignIn = new Map(signIns.map((s) => [s.userId, s.at]));
  return people.map((p) => ({
    id: p.id,
    name: p.name,
    email: p.email,
    familyRole: p.familyRole,
    status: p.status,
    isAdmin: p.isAdmin,
    hasPassword: withPassword.has(p.id),
    lastSignInAt: lastSignIn.get(p.id)?.toISOString() ?? null,
    access: entries.filter((e) => e.userId === p.id).map((e) => ({ app: e.appKey, role: e.role })),
  }));
}

export async function getPerson(id: string): Promise<Person> {
  const [person] = await listPeople(id);
  if (!person) throw new Refused("There's no such person.", 404);
  return person;
}

/** Every entry must name a registered app and one of its roles; an app without roles takes none. */
async function checkEntries(tx: Queryable, entries: AccessEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const known = await tx
    .select({ key: apps.key, name: apps.name, roles: apps.roles })
    .from(apps)
    .where(
      and(
        eq(apps.kind, "app"),
        inArray(
          apps.key,
          entries.map((e) => e.app),
        ),
      ),
    );
  for (const entry of entries) {
    const app = known.find((a) => a.key === entry.app);
    if (!app) throw new Refused(`There's no app called ${entry.app}.`);
    if (app.roles.length === 0 && entry.role !== null)
      throw new Refused(`${app.name} has no roles.`);
    if (app.roles.length > 0 && !(entry.role !== null && app.roles.includes(entry.role)))
      throw new Refused(`Choose a role for ${app.name}: ${app.roles.join(", ")}.`);
  }
}

export async function getDefaults(tx: Queryable = db): Promise<AccessDefaults> {
  const rows = await tx.select().from(accessDefaults).orderBy(asc(accessDefaults.appKey));
  const of = (role: FamilyRole) =>
    rows.filter((r) => r.familyRole === role).map((r) => ({ app: r.appKey, role: r.role }));
  return { parent: of("parent"), kid: of("kid") };
}

export async function setDefaults(familyRole: FamilyRole, entries: AccessEntry[]): Promise<void> {
  await db.transaction(async (tx) => {
    await checkEntries(tx, entries);
    await tx.delete(accessDefaults).where(eq(accessDefaults.familyRole, familyRole));
    if (entries.length)
      await tx
        .insert(accessDefaults)
        .values(entries.map((e) => ({ familyRole, appKey: e.app, role: e.role })));
  });
}

export interface NewPerson {
  name: string;
  email: string;
  familyRole: FamilyRole;
  access?: AccessEntry[] | undefined;
  isAdmin?: boolean;
}

/** Adds a person with the access given, or their family role's defaults. They have no password yet. */
export async function insertPerson(tx: Tx, input: NewPerson): Promise<string> {
  const entries = input.access ?? (await getDefaults(tx))[input.familyRole];
  await checkEntries(tx, entries);
  const [row] = await tx
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      familyRole: input.familyRole,
      isAdmin: input.isAdmin ?? false,
    })
    .returning({ id: users.id });
  if (!row) throw new Error("insert returned no row");
  if (entries.length)
    await tx
      .insert(access)
      .values(entries.map((e) => ({ userId: row.id, appKey: e.app, role: e.role })));
  return row.id;
}

export async function createPerson(input: NewPerson): Promise<Person> {
  try {
    return await getPerson(await db.transaction((tx) => insertPerson(tx, input)));
  } catch (err) {
    if (isUniqueViolation(err)) throw new Refused(EMAIL_TAKEN, 409);
    throw err;
  }
}

export async function updatePerson(
  id: string,
  patch: Partial<Pick<Person, "name" | "email" | "familyRole" | "status" | "isAdmin">>,
): Promise<Person> {
  try {
    await db.transaction(async (tx) => {
      // Locks every admin row, so two changes at once can't each remove "the other" admin.
      const admins = await tx
        .select({ id: users.id, status: users.status })
        .from(users)
        .where(eq(users.isAdmin, true))
        .for("update");
      const loses = patch.isAdmin === false || patch.status === "paused";
      const others = admins.filter((a) => a.id !== id && a.status === "active");
      if (loses && admins.some((a) => a.id === id) && others.length === 0)
        throw new Refused("This is the only active admin. Make someone else an admin first.", 409);

      const rows = await tx
        .update(users)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(users.id, id))
        .returning({ id: users.id });
      if (rows.length === 0) throw new Refused("There's no such person.", 404);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new Refused(EMAIL_TAKEN, 409);
    throw err;
  }
  // The check refuses a paused person anyway; this also ends the portal's own session on every device.
  if (patch.status === "paused") {
    await endSessions(id);
    await deletePasswordLinks(id);
  }
  return getPerson(id);
}

export async function setAccess(id: string, entries: AccessEntry[]): Promise<Person> {
  await db.transaction(async (tx) => {
    const [person] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, id))
      .for("update");
    if (!person) throw new Refused("There's no such person.", 404);
    await checkEntries(tx, entries);
    await tx.delete(access).where(eq(access.userId, id));
    if (entries.length)
      await tx
        .insert(access)
        .values(entries.map((e) => ({ userId: id, appKey: e.app, role: e.role })));
  });
  return getPerson(id);
}

export async function endSessions(userId: string): Promise<void> {
  await (await auth.$context).internalAdapter.deleteUserSessions(userId);
}

// ── Password links (ADR 0009) ────────────────────────────────────────────────────────────────────────────────────────

/** Long enough to hand over in person, short enough that a forgotten one stops working. */
const LINK_HOURS = 72;

/** Better Auth's own prefix: its reset-password route looks the token up by it. */
const identifier = (token: string) => `reset-password:${token}`;

async function deletePasswordLinks(userId: string): Promise<void> {
  await db.delete(verifications).where(eq(verifications.value, userId));
}

/** A one-time link to set a password. Making one ends any earlier link for that person. */
export async function createPasswordLink(userId: string): Promise<PasswordLink> {
  const person = await getPerson(userId);
  if (person.status !== "active")
    throw new Refused(`${person.name} is paused. Make them active first.`, 409);
  const token = randomToken();
  const expiresAt = new Date(Date.now() + LINK_HOURS * 60 * 60 * 1000);
  await deletePasswordLinks(userId);
  await (await auth.$context).internalAdapter.createVerificationValue({
    identifier: identifier(token),
    value: userId,
    expiresAt,
  });
  // After the #, so the token never reaches a server log or a Referer header.
  return { url: `${config.webUrl}/set-password#${token}`, expiresAt: expiresAt.toISOString() };
}

/** Whose link this is, or null when it was used, replaced or is too old. */
export async function findPasswordLink(
  token: string,
): Promise<{ id: string; name: string; email: string } | null> {
  const row = await (await auth.$context).internalAdapter.findVerificationValue(identifier(token));
  if (!row || row.expiresAt < new Date()) return null;
  const [person] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(and(eq(users.id, row.value), eq(users.status, "active")));
  return person ?? null;
}
