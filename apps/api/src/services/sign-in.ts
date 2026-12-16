// Signing in, with a limit on password guessing and a log of every attempt.

import type { SignInEntry, SignInResult } from "@homeportal/shared";
import { and, count, desc, eq, gt, lt, ne, sql } from "drizzle-orm";
import { auth, PAUSED } from "../auth.js";
import { db } from "../db/index.js";
import { apps, signInLog, users } from "../db/schema.js";
import { log } from "../lib/logger.js";

/**
 * After this many wrong passwords for one email within the window, even the right one is refused until the window
 * has passed. Counted per email, not per address: behind k3s' load balancer every device looks like 10.42.0.1.
 */
export const MAX_WRONG = 10;
export const WINDOW_MINUTES = 15;

const LOG_DAYS = 180;

/** Better Auth's error, whichever copy of the class threw it. */
function errorCode(err: unknown): { status: number; code?: string } | null {
  const e = err as { statusCode?: unknown; body?: { code?: string } } | null;
  return typeof e?.statusCode === "number"
    ? { status: e.statusCode, ...(e.body?.code ? { code: e.body.code } : {}) }
    : null;
}

/** Wrong passwords for this email since its last good sign-in, within the window. */
async function recentWrong(email: string): Promise<number> {
  const since = sql`greatest(
    now() - make_interval(mins => ${WINDOW_MINUTES}),
    coalesce((select max(at) from ${signInLog} where email = ${email} and result = 'ok'), '-infinity')
  )`;
  const [row] = await db
    .select({ n: count() })
    .from(signInLog)
    .where(and(eq(signInLog.email, email), eq(signInLog.result, "wrong"), gt(signInLog.at, since)));
  return row?.n ?? 0;
}

async function record(
  email: string,
  result: SignInResult,
  userAgent: string | null,
  appKey: string | null,
) {
  const [person] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  await db.insert(signInLog).values({
    userId: person?.id ?? null,
    email,
    result,
    userAgent: userAgent?.slice(0, 300) ?? null,
    appKey,
  });
  // The event without the email: a mistyped one can be a password.
  log[result === "ok" ? "info" : "warn"](
    {
      event: appKey ? "password_again" : "sign_in",
      result,
      ...(appKey ? { app: appKey } : {}),
      ...(person ? { person_id: person.id } : {}),
    },
    appKey ? "password asked again" : "sign-in attempt",
  );
}

/**
 * One password check at a time per email. Without this, many guesses sent at once would all see a count below the
 * limit. In memory is enough: there is one API process (deployment-api.yaml).
 */
const queues = new Map<string, Promise<unknown>>();
async function oneAtATime<T>(email: string, fn: () => Promise<T>): Promise<T> {
  const before = queues.get(email) ?? Promise.resolve();
  const run = before.then(fn, fn);
  queues.set(email, run);
  try {
    return await run;
  } finally {
    if (queues.get(email) === run) queues.delete(email);
  }
}

export type PasswordOutcome =
  | { result: "ok"; setCookie: string[] }
  | { result: Exclude<SignInResult, "ok"> };

/**
 * Runs one password check under the guessing limit, and logs how it went. `appKey`: the password was asked again for
 * this app (ADR 0013), which counts toward the same limit.
 */
function checkPassword(
  email: string,
  headers: Headers,
  attempt: () => Promise<{ headers: Headers }>,
  { limited = true, appKey = null }: { limited?: boolean; appKey?: string | null } = {},
): Promise<PasswordOutcome> {
  const userAgent = headers.get("user-agent");
  const note = (result: SignInResult) => record(email, result, userAgent, appKey);
  return oneAtATime(email, async () => {
    if (limited && (await recentWrong(email)) >= MAX_WRONG) {
      await note("limited");
      return { result: "limited" };
    }
    try {
      const setCookie = (await attempt()).headers.getSetCookie();
      await note("ok");
      return { result: "ok", setCookie };
    } catch (err) {
      const known = errorCode(err);
      if (known?.code === PAUSED) {
        await note("paused");
        return { result: "paused" };
      }
      if (known?.status === 401 || known?.code === "INVALID_PASSWORD") {
        await note("wrong");
        return { result: "wrong" };
      }
      throw err;
    }
  });
}

/** `limited: false` only right after a password was set from a one-time link, which already proved who it is. */
export function signIn(
  input: { email: string; password: string },
  headers: Headers,
  options: { limited?: boolean } = {},
): Promise<PasswordOutcome> {
  return checkPassword(
    input.email,
    headers,
    () => auth.api.signInEmail({ body: input, headers, returnHeaders: true }),
    options,
  );
}

/** The password asked again for an app (ADR 0013): checked against the signed-in person's own, with no new session. */
export function confirmPassword(
  email: string,
  appKey: string,
  password: string,
  headers: Headers,
): Promise<PasswordOutcome> {
  return checkPassword(
    email,
    headers,
    () => auth.api.verifyPassword({ body: { password }, headers, returnHeaders: true }),
    { appKey },
  );
}

/** Under the same limit: an unlocked computer must not be a way to guess the password. Ends the other sessions. */
export function changePassword(
  email: string,
  input: { currentPassword: string; newPassword: string },
  headers: Headers,
): Promise<PasswordOutcome> {
  return checkPassword(email, headers, () =>
    auth.api.changePassword({
      body: { ...input, revokeOtherSessions: true },
      headers,
      returnHeaders: true,
    }),
  );
}

export async function listSignIns(
  filter: { personId?: string; failedOnly?: boolean } = {},
  limit = 200,
): Promise<SignInEntry[]> {
  const rows = await db
    .select({
      id: signInLog.id,
      personId: signInLog.userId,
      personName: users.name,
      email: signInLog.email,
      result: signInLog.result,
      userAgent: signInLog.userAgent,
      forApp: sql<string | null>`coalesce(${apps.name}, ${signInLog.appKey})`,
      at: signInLog.at,
    })
    .from(signInLog)
    .leftJoin(users, eq(users.id, signInLog.userId))
    .leftJoin(apps, eq(apps.key, signInLog.appKey))
    .where(
      and(
        filter.personId ? eq(signInLog.userId, filter.personId) : undefined,
        filter.failedOnly ? ne(signInLog.result, "ok") : undefined,
      ),
    )
    .orderBy(desc(signInLog.at))
    .limit(limit);
  return rows.map((r) => ({ ...r, at: r.at.toISOString() }));
}

/** Drops log lines older than LOG_DAYS. Runs at boot and once a day. */
export async function pruneSignInLog(): Promise<number> {
  const rows = await db
    .delete(signInLog)
    .where(lt(signInLog.at, sql`now() - make_interval(days => ${LOG_DAYS})`))
    .returning({ id: signInLog.id });
  return rows.length;
}
