// How long a portal session lasts (ADR 0019): 30 days from signing in, never extended (Better Auth's `expiresIn`, with
// refresh off), and less when it goes 7 days unused. Using the portal or any home app counts, Argo CD and Grafana too.

import { eq, lt, or } from "drizzle-orm";
import { db } from "../db/index.js";
import { sessions } from "../db/schema.js";
import { log } from "../lib/logger.js";

const DAY = 24 * 60 * 60_000;
export const MAX_DAYS = 30;
export const IDLE_DAYS = 7;
/** Use is written at most this often: a page that asks every few seconds isn't a write each time. */
export const TOUCH_MS = 60 * 60_000;

/**
 * Whether the session may go on: it ends here when it has gone `IDLE_DAYS` unused, and otherwise this use is recorded.
 * Ending it deletes the row, which ends its app sign-ins too (`oidc_sign_ins`, ADR 0015).
 */
export async function keepAlive(
  session: { id: string; userId: string; lastActiveAt: Date },
  now = new Date(),
): Promise<boolean> {
  const unused = now.getTime() - session.lastActiveAt.getTime();
  if (unused > IDLE_DAYS * DAY) {
    await db.delete(sessions).where(eq(sessions.id, session.id));
    log.info(
      {
        event: "session.idle_ended",
        person_id: session.userId,
        unused_days: Math.floor(unused / DAY),
      },
      "a session ended after going unused",
    );
    return false;
  }
  if (unused > TOUCH_MS)
    await db.update(sessions).set({ lastActiveAt: now }).where(eq(sessions.id, session.id));
  return true;
}

/** Removes the sessions that can't be used any more: past 30 days, or 7 days unused. Runs at boot and once a day. */
export async function pruneSessions(now = new Date()): Promise<number> {
  const rows = await db
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, now),
        lt(sessions.lastActiveAt, new Date(now.getTime() - IDLE_DAYS * DAY)),
      ),
    )
    .returning({ id: sessions.id });
  return rows.length;
}
