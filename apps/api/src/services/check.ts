// The two questions an app asks (ADR 0010): who is this and can they use me, and who are my people.

import type { FamilyRole } from "@homeportal/shared";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "../auth.js";
import { db } from "../db/index.js";
import { access, apps, users } from "../db/schema.js";
import { sha256 } from "./secrets.js";

export interface CheckedPerson {
  id: string;
  name: string;
  email: string;
}

export type CheckResult =
  | { status: "ok"; person: CheckedPerson; role: string | null; appUrl: string }
  | { status: "no_access" }
  | { status: "signed_out" }
  | { status: "unknown_app" };

/**
 * The signed-in, active person behind these headers. The person is read from the database every time, so pausing
 * someone or changing their name takes effect at once. `refresh` renews a session that is in use; only the portal's
 * own pages do that, because only they can hand the browser the new cookie.
 */
export async function readSession(headers: Headers, refresh = false) {
  const result = await auth.api.getSession({
    headers,
    query: { disableRefresh: !refresh },
    returnHeaders: true,
  });
  const session = result.response;
  if (!session) return null;
  const [person] = await db.select().from(users).where(eq(users.id, session.user.id));
  if (person?.status !== "active") return null;
  return { person, sessionId: session.session.id, setCookie: result.headers.getSetCookie() };
}

export async function checkAccess(headers: Headers, appKey: string): Promise<CheckResult> {
  const [app] = await db
    .select()
    .from(apps)
    .where(and(eq(apps.key, appKey), eq(apps.kind, "app")));
  if (!app) return { status: "unknown_app" };

  const session = await readSession(headers);
  if (!session) return { status: "signed_out" };
  const { person } = session;

  const [entry] = await db
    .select({ role: access.role })
    .from(access)
    .where(and(eq(access.userId, person.id), eq(access.appKey, app.key)));
  // A role the app doesn't offer counts as no access, never as some access.
  const valid =
    entry !== undefined &&
    (app.roles.length === 0 ? entry.role === null : app.roles.includes(entry.role ?? ""));
  if (!valid) return { status: "no_access" };

  return {
    status: "ok",
    person: { id: person.id, name: person.name, email: person.email },
    role: entry.role,
    appUrl: app.url,
  };
}

export interface FamilyMember extends CheckedPerson {
  familyRole: FamilyRole;
  role: string | null;
  /** A paused person stays on the list: their events and homework still need a name. */
  active: boolean;
}

/** Everyone with access to the app this secret belongs to, or null when it belongs to none. */
export async function familyList(secret: string): Promise<FamilyMember[] | null> {
  const [app] = await db
    .select({ key: apps.key })
    .from(apps)
    .where(and(eq(apps.secretHash, sha256(secret)), eq(apps.kind, "app")));
  if (!app) return null;
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      familyRole: users.familyRole,
      status: users.status,
      role: access.role,
    })
    .from(access)
    .innerJoin(users, eq(users.id, access.userId))
    .where(eq(access.appKey, app.key))
    .orderBy(asc(users.createdAt));
  return rows.map(({ status, ...person }) => ({ ...person, active: status === "active" }));
}
