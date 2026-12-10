// Passwords and sessions: Better Auth, on the house setup, with no plugins (ADR 0002). Its routes aren't exposed
// directly. routes/account.ts calls the few the portal uses, so a Better Auth route we didn't choose is never open.

import { PASSWORD_MAX, PASSWORD_MIN } from "@homeportal/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { config } from "./config.js";
import { db } from "./db/index.js";
import * as schema from "./db/schema.js";
import { log } from "./lib/logger.js";

const WRONG_CREDENTIALS = /invalid (password|email)|user not found|password not found/i;

const DAY = 60 * 60 * 24;

/** Better Auth's error code when a paused person gives the right password. */
export const PAUSED = "PERSON_PAUSED";

export const auth = betterAuth({
  secret: config.betterAuthSecret,
  baseURL: config.betterAuthUrl,
  /**
   * Better Auth's own output as one JSON line through pino, not coloured console text. Only the message and an
   * Error travel: its other arguments can be request data.
   */
  logger: {
    log: (level, message, ...args) => {
      const err = args.find((arg) => arg instanceof Error);
      // A wrong password is a person typing, not a failure.
      const lvl = level === "error" && WRONG_CREDENTIALS.test(message) ? "warn" : level;
      log[lvl]({ event: "auth.log", detail: message, ...(err ? { err } : {}) }, "better-auth");
    },
  },
  telemetry: { enabled: false },
  database: drizzleAdapter(db, { provider: "pg", usePlural: true, schema, transaction: true }),
  trustedOrigins: [config.webUrl],
  // Our own columns on `users`, declared so Better Auth accepts the schema. `input: false`: it never writes them.
  user: {
    additionalFields: {
      familyRole: { type: "string", required: true, input: false },
      status: { type: "string", required: true, input: false, defaultValue: "active" },
      isAdmin: { type: "boolean", required: true, input: false, defaultValue: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    // People are added by a portal admin (ADR 0008), never by signing up.
    disableSignUp: true,
    minPasswordLength: PASSWORD_MIN,
    maxPasswordLength: PASSWORD_MAX,
    revokeSessionsOnPasswordReset: true,
  },
  // A copy of the database must not hold working password links.
  verification: { storeIdentifier: "hashed" },
  session: {
    // 30 days, renewed when the portal itself is opened. Apps only read the session: a renewal needs a new cookie,
    // and their check can't hand one to the browser.
    expiresIn: 30 * DAY,
    updateAge: DAY,
  },
  databaseHooks: {
    session: {
      create: {
        // Runs after the password was right, so it tells nobody whether an account exists.
        before: async (session) => {
          const [person] = await db
            .select({ status: schema.users.status })
            .from(schema.users)
            .where(eq(schema.users.id, session.userId));
          if (person?.status !== "active")
            throw new APIError("FORBIDDEN", { code: PAUSED, message: "This person is paused." });
        },
      },
    },
  },
  advanced: {
    // Its own name: the apps that haven't moved all use `better-auth.session_token` on .arch.internal (ADR 0004).
    cookiePrefix: "homeportal",
    // Postgres generates the uuids.
    database: { generateId: false },
    ...(config.cookieDomain
      ? { crossSubDomainCookies: { enabled: true, domain: config.cookieDomain } }
      : {}),
  },
});
