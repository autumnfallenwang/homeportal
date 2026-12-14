// Who may call what on the portal's own API. The web app's redirects are convenience; this is the enforcement.
//
//   /health, /api/public/*   anyone
//   /api/admin/*             portal admins (ADR 0008)
//   every other /api/*       anyone signed in
//   /internal/*              the home apps, inside the cluster only: the Ingress doesn't route it

import type { Me } from "@homeportal/shared";
import type { MiddlewareHandler } from "hono";
import { config } from "../config.js";
import { withLogContext } from "../lib/logger.js";
import { readSession } from "../services/check.js";

export type Env = { Variables: { me: Me; sessionId: string; req_id: string } };

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Changes are taken only from the portal's own web address. The cookie reaches every arch.internal page, so the
 * cookie alone doesn't prove that the request came from the portal. Browsers always send Origin with a change.
 */
export const ownOriginOnly: MiddlewareHandler = async (c, next) => {
  if (SAFE.has(c.req.method) || c.req.header("origin") === config.webUrl) return next();
  return c.json({ error: "This request didn't come from the portal." }, 403);
};

export const signedIn: MiddlewareHandler<Env> = async (c, next) => {
  if (c.req.path.startsWith("/api/public/")) return next();
  // Only /api/me renews the session: the web app calls it once per page load.
  const session = await readSession(c.req.raw.headers, c.req.path === "/api/me");
  if (!session) return c.json({ error: "Sign in first." }, 401);
  const { id, name, email, isAdmin } = session.person;
  c.set("me", { id, name, email, isAdmin });
  c.set("sessionId", session.sessionId);
  for (const cookie of session.setCookie) c.header("set-cookie", cookie, { append: true });
  return withLogContext({ person_id: id }, next);
};

export const adminOnly: MiddlewareHandler<Env> = async (c, next) => {
  if (c.get("me").isAdmin) return next();
  return c.json({ error: "Only a portal admin can do this." }, 403);
};
