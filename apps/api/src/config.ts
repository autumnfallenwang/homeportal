/**
 * Environment configuration. Dev reads `apps/api/.env` via `tsx --env-file`; the cluster injects env vars from the
 * Helm chart. Same code, different values.
 */
const apiPort = Number(process.env.API_PORT ?? 3001);

export const config = {
  databaseUrl: process.env.DATABASE_URL,
  apiPort,
  /**
   * The portal's web app, as an origin (no trailing slash). The only address that may change anything here (CORS and
   * the origin check), and where password links point.
   */
  webUrl: new URL(process.env.WEB_URL ?? "http://localhost:3000").origin,
  /**
   * Signs the session cookie. Required: index.ts refuses to start without it. Tests get a fixed one.
   */
  betterAuthSecret:
    process.env.BETTER_AUTH_SECRET ??
    (process.env.NODE_ENV === "test" ? "test-only-better-auth-secret-0123456789" : undefined),
  /** This API's own public URL: Better Auth's baseURL. With https, the cookie is marked Secure. */
  betterAuthUrl: process.env.BETTER_AUTH_URL ?? `http://localhost:${apiPort}`,
  /**
   * `.arch.internal` in the cluster, so one session reaches every home app (ADR 0004).
   * ⚠️ Must stay UNSET locally: a `.arch.internal` cookie is invalid on localhost and silently dropped.
   */
  cookieDomain: process.env.COOKIE_DOMAIN?.trim() || undefined,
} as const;
