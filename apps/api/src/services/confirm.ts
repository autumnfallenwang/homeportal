// Asking for the password again (ADR 0013). An app that wants it says, in each check, how long it may go unused. The
// portal keeps, per session and app, when the password was last given or the app last used.

import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "../db/index.js";
import { apps, confirmations } from "../db/schema.js";

const MINUTE = 60_000;

/**
 * Was the password given recently enough for this app, or the app used since, within `idleMinutes`? A session with no
 * row yet counts from its sign-in, so signing in on the way to the app is enough. A yes moves the clock on.
 */
export async function stillConfirmed(
  session: { sessionId: string; signedInAt: Date },
  appKey: string,
  idleMinutes: number,
): Promise<boolean> {
  const [row] = await db
    .select({ lastUsedAt: confirmations.lastUsedAt })
    .from(confirmations)
    .where(and(eq(confirmations.sessionId, session.sessionId), eq(confirmations.appKey, appKey)));
  const last = row ? row.lastUsedAt : session.signedInAt;
  if (!last || last.getTime() < Date.now() - idleMinutes * MINUTE) return false;
  await db
    .insert(confirmations)
    .values({ sessionId: session.sessionId, appKey, lastUsedAt: new Date() })
    .onConflictDoUpdate({
      target: [confirmations.sessionId, confirmations.appKey],
      set: { lastUsedAt: new Date() },
      // A Lock that landed while this check was running stays locked.
      setWhere: isNotNull(confirmations.lastUsedAt),
    });
  return true;
}

async function setLastUsed(sessionId: string, appKey: string, lastUsedAt: Date | null) {
  const [app] = await db.select({ key: apps.key }).from(apps).where(eq(apps.key, appKey));
  if (!app) return;
  await db
    .insert(confirmations)
    .values({ sessionId, appKey, lastUsedAt })
    .onConflictDoUpdate({
      target: [confirmations.sessionId, confirmations.appKey],
      set: { lastUsedAt },
    });
}

/** The right password was given on the portal's page for this app. */
export const confirmFor = (sessionId: string, appKey: string) =>
  setLastUsed(sessionId, appKey, new Date());

/** The app's Lock button: its next check asks for the password, even right after sign-in. */
export const lockFor = (sessionId: string, appKey: string) => setLastUsed(sessionId, appKey, null);
