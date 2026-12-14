// The check as Hono middleware. Only Hono's types are used, from the app's own version.

import type { MiddlewareHandler } from "hono";
import {
  createPortalClient,
  type PortalClient,
  type PortalClientOptions,
  type PortalPerson,
} from "./portal.js";

/** `c.get("person")` after `portalAuth`. Use as `new Hono<PortalEnv>()`. */
export type PortalEnv = { Variables: { person: PortalPerson } };

export interface PortalAuthOptions extends PortalClientOptions {
  /** A client made earlier, to share its memory with other code. */
  client?: PortalClient;
  /**
   * Web addresses that may send changes. Default: the app's address as registered in the portal. Set it only when
   * the app's web runs somewhere else, as in local development.
   */
  origins?: string[];
  /** Routes that stay open, such as a health check or routes with device keys. */
  isPublic?: (path: string, method: string) => boolean;
  /** Called when the portal couldn't be asked, for the app's log. */
  onUnavailable?: (err: unknown) => void;
}

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Lets a request through only for a person with access to this app, and sets `c.get("person")`. Otherwise:
 *
 *   401 { error: "signed_out", signInUrl }        send the browser to `signInUrl` + "?return=" + this page's address
 *   403 { error: "no_access", portalUrl }         show "no access", with a link to the portal
 *   403 { error: "confirm_needed", confirmUrl }   with `confirmAfterIdleMinutes` only: send the browser to
 *                                                 `confirmUrl` + "?return=" + this page's address
 *   403 { error: "wrong_origin" }                 a change sent by another site's page
 *   503 { error: "portal_unavailable" }           say so and try again; don't send people to sign in
 *
 * Put it after the app's CORS middleware, so the browser can read these answers.
 */
export function portalAuth(options: PortalAuthOptions): MiddlewareHandler<PortalEnv> {
  const client = options.client ?? createPortalClient(options);
  return async (c, next) => {
    const { method, path } = c.req;
    // A CORS preflight never carries the cookie, and reaches no route that does anything.
    if (method === "OPTIONS" || options.isPublic?.(path, method)) return next();

    let result: Awaited<ReturnType<PortalClient["check"]>>;
    try {
      result = await client.check(c.req.header("cookie"));
    } catch (err) {
      options.onUnavailable?.(err);
      return c.json({ error: "portal_unavailable" }, 503);
    }
    if (result.status === "signed_out")
      return c.json({ error: "signed_out", signInUrl: `${client.webUrl}/sign-in` }, 401);
    if (result.status === "confirm_needed")
      return c.json({ error: "confirm_needed", confirmUrl: `${client.webUrl}/confirm` }, 403);
    if (result.status !== "ok")
      return c.json({ error: "no_access", portalUrl: client.webUrl }, 403);

    // The shared cookie comes with requests from any arch.internal page, so a change must also come from the app's
    // own web address. Browsers always send Origin with a change; a request without one is the app's own server
    // passing the cookie on.
    const origin = c.req.header("origin");
    const allowed = options.origins ?? [result.appOrigin];
    if (!SAFE.has(method) && origin !== undefined && !allowed.includes(origin))
      return c.json({ error: "wrong_origin" }, 403);

    c.set("person", result.person);
    return next();
  };
}

/** After `portalAuth`: only these roles. The app decides what each role may do (ADR 0003). */
export function requireRole(...roles: string[]): MiddlewareHandler<PortalEnv> {
  return async (c, next) => {
    const role = c.get("person")?.role;
    if (typeof role === "string" && roles.includes(role)) return next();
    return c.json({ error: "wrong_role" }, 403);
  };
}
