// The two questions an app asks (ADR 0010): who is this and can they use me, and who are my people.

import { and, asc, eq } from "drizzle-orm";
import { auth } from "../auth.js";
import { db } from "../db/index.js";
import { access, apps, sessions, users } from "../db/schema.js";
import { stillConfirmed } from "./confirm.js";
import { sha256 } from "./secrets.js";
import { keepAlive } from "./session-life.js";

export interface CheckedPerson {
  id: string;
  name: string;
  email: string;
}

export type CheckResult =
  | { status: "ok"; person: CheckedPerson; role: string | null; appUrl: string }
  | { status: "no_access" }
  | { status: "signed_out" }
  /** Signed in with access, but the app asks for the password again and it wasn't given recently (ADR 0013). */
  | { status: "confirm_needed" }
  | { status: "unknown_app" };

/**
 * The signed-in, active person behind these headers. The person is read from the database every time, so pausing
 * someone or changing their name takes effect at once. Every read is a use of the session: one unused for 7 days ends
 * here (ADR 0019). Sessions are never extended, so there is no cookie to renew.
 */
export async function readSession(headers: Headers) {
  const result = await auth.api.getSession({ headers, returnHeaders: true });
  const session = result.response;
  if (!session) return null;
  const [row] = await db
    .select({ person: users, lastActiveAt: sessions.lastActiveAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, session.session.id));
  const person = row?.person;
  if (!row || person?.status !== "active") return null;
  if (
    !(await keepAlive({
      id: session.session.id,
      userId: person.id,
      lastActiveAt: row.lastActiveAt,
    }))
  )
    return null;
  return {
    person,
    sessionId: session.session.id,
    signedInAt: new Date(session.session.createdAt),
    setCookie: result.headers.getSetCookie(),
  };
}

/**
 * `confirmAfterIdleMinutes`: the app asks for the password again when it hasn't been used for this long (ADR 0013).
 * Apps that don't send it are answered as before.
 */
export async function checkAccess(
  headers: Headers,
  appKey: string,
  confirmAfterIdleMinutes?: number,
): Promise<CheckResult> {
  const [app] = await db
    .select()
    .from(apps)
    .where(and(eq(apps.key, appKey), eq(apps.kind, "app")));
  if (!app) return { status: "unknown_app" };

  const session = await readSession(headers);
  if (!session) return { status: "signed_out" };
  const { person } = session;

  const entry = await accessTo(app, person.id);
  if (!entry) return { status: "no_access" };

  if (
    confirmAfterIdleMinutes !== undefined &&
    !(await stillConfirmed(session, app.key, confirmAfterIdleMinutes))
  )
    return { status: "confirm_needed" };

  return {
    status: "ok",
    person: { id: person.id, name: person.name, email: person.email },
    role: entry.role,
    appUrl: app.url,
  };
}

/** The person's access to this app, or null. A role the app doesn't offer counts as no access, never as some access. */
async function accessTo(app: { key: string; roles: string[] }, personId: string) {
  const [entry] = await db
    .select({ role: access.role })
    .from(access)
    .where(and(eq(access.userId, personId), eq(access.appKey, app.key)));
  const valid =
    entry !== undefined &&
    (app.roles.length === 0 ? entry.role === null : app.roles.includes(entry.role ?? ""));
  return valid ? entry : null;
}

/** May this person open this app? For the password-again page, which only confirms for apps the person can open. */
export async function canOpen(personId: string, appKey: string): Promise<boolean> {
  const [app] = await db
    .select()
    .from(apps)
    .where(and(eq(apps.key, appKey), eq(apps.kind, "app")));
  return app !== undefined && (await accessTo(app, personId)) !== null;
}

export interface FamilyMember extends CheckedPerson {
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
      status: users.status,
      role: access.role,
    })
    .from(access)
    .innerJoin(users, eq(users.id, access.userId))
    .where(eq(access.appKey, app.key))
    .orderBy(asc(users.createdAt));
  return rows.map(({ status, ...person }) => ({ ...person, active: status === "active" }));
}
