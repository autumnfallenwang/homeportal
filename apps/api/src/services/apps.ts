// The registered apps, the front page, and the addresses people may be sent back to.

import type {
  AdminApp,
  CreateAppInput,
  HomeApp,
  HomeResponse,
  UpdateAppInput,
} from "@homeportal/shared";
import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";
import { db } from "../db/index.js";
import { access, accessDefaults, apps } from "../db/schema.js";
import { isUniqueViolation, Refused } from "./people.js";
import { randomToken, sha256 } from "./secrets.js";

type AppRow = typeof apps.$inferSelect;

const toAdminApp = (row: AppRow): AdminApp => ({
  key: row.key,
  name: row.name,
  description: row.description,
  url: row.url,
  icon: row.icon,
  kind: row.kind,
  roles: row.roles,
  usesPortal: row.usesPortal,
  hasSecret: row.secretHash !== null,
});

const toHomeApp = (row: AppRow): HomeApp => ({
  key: row.key,
  name: row.name,
  description: row.description,
  url: row.url,
  icon: row.icon,
  usesPortal: row.usesPortal,
});

const inOrder = [asc(apps.position), asc(apps.name)] as const;

export async function listApps(): Promise<AdminApp[]> {
  return (
    await db
      .select()
      .from(apps)
      .orderBy(...inOrder)
  ).map(toAdminApp);
}

/** What this person's front page shows. Convenience only: each app checks access itself (ADR 0005). */
export async function homeFor(person: { id: string; isAdmin: boolean }): Promise<HomeResponse> {
  const mine = await db
    .select({ app: apps })
    .from(access)
    .innerJoin(apps, eq(apps.key, access.appKey))
    .where(and(eq(access.userId, person.id), eq(apps.kind, "app")))
    .orderBy(...inOrder);
  const links = person.isAdmin
    ? await db
        .select()
        .from(apps)
        .where(eq(apps.kind, "link"))
        .orderBy(...inOrder)
    : [];
  return { apps: mine.map((r) => toHomeApp(r.app)), links: links.map(toHomeApp) };
}

export async function createApp(input: z.output<typeof CreateAppInput>) {
  try {
    const [row] = await db.insert(apps).values(input).returning();
    if (!row) throw new Error("insert returned no row");
    return toAdminApp(row);
  } catch (err) {
    if (isUniqueViolation(err)) throw new Refused(`${input.key} is already registered.`, 409);
    throw err;
  }
}

export async function updateApp(key: string, patch: UpdateAppInput): Promise<AdminApp> {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(apps).where(eq(apps.key, key)).for("update");
    if (!current) throw new Refused("There's no such app.", 404);

    // A role that people still have can't disappear under them, and an app can't gain or lose roles as a whole
    // while its entries say otherwise. The admin changes those people first.
    const roles = patch.roles ?? current.roles;
    const isApp = (patch.kind ?? current.kind) === "app";
    const fits = (role: string | null) =>
      isApp && (roles.length === 0 ? role === null : role !== null && roles.includes(role));
    const used = [
      ...(await tx.select({ role: access.role }).from(access).where(eq(access.appKey, key))),
      ...(await tx
        .select({ role: accessDefaults.role })
        .from(accessDefaults)
        .where(eq(accessDefaults.appKey, key))),
    ];
    const misfit = used.find((u) => !fits(u.role));
    if (misfit)
      throw new Refused(
        misfit.role === null || !isApp
          ? "Some people or defaults already have access to this app. Remove that first."
          : `The role "${misfit.role}" is still used by a person or a default. Change that first.`,
        409,
      );

    const [row] = await tx
      .update(apps)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(apps.key, key))
      .returning();
    if (!row) throw new Error("update returned no row");
    return toAdminApp(row);
  });
}

/** Takes the app off the portal, with everyone's access to it. The app's own data isn't touched. */
export async function deleteApp(key: string): Promise<void> {
  const rows = await db.delete(apps).where(eq(apps.key, key)).returning({ key: apps.key });
  if (rows.length === 0) throw new Refused("There's no such app.", 404);
}

/** A new secret for the family list. Shown once; only its hash is kept, and the old one stops working. */
export async function createAppSecret(key: string): Promise<string> {
  const secret = `hps_${randomToken()}`;
  const rows = await db
    .update(apps)
    .set({ secretHash: sha256(secret), updatedAt: new Date() })
    .where(and(eq(apps.key, key), eq(apps.kind, "app")))
    .returning({ key: apps.key });
  if (rows.length === 0) throw new Refused("There's no such app.", 404);
  return secret;
}

/**
 * Where to send someone after sign-in. Only a page of a registered app (the same scheme, host and port) comes back;
 * anything else is null, so a link can't use the portal to send people to another site.
 */
export async function returnTarget(value: string): Promise<{ url: string; name: string } | null> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password)
    return null;
  const rows = await db
    .select({ name: apps.name, url: apps.url })
    .from(apps)
    .where(eq(apps.kind, "app"));
  const app = rows.find((row) => new URL(row.url).origin === url.origin);
  return app ? { url: url.href, name: app.name } : null;
}
