// OpenID Connect endpoints (ADR 0014), mounted at /api/oidc before the portal's own /api middleware: the apps call
// these from their servers (token, userinfo, keys), and the browser arrives at authorize from another site.
//
//   GET  /.well-known/openid-configuration
//   GET  /jwks
//   GET  /authorize      signed out → the portal's sign-in; not an admin → access_denied; the password needed
//                        again → the portal's /confirm; else a one-time code to the app's registered address
//   POST /token          authorization_code only
//   GET  /userinfo       (and POST)

import type { Context } from "hono";
import { Hono } from "hono";
import { config } from "../config.js";
import { log } from "../lib/logger.js";
import { readSession } from "../services/check.js";
import { stillConfirmed } from "../services/confirm.js";
import {
  ACCESS_TOKEN_LIFETIME,
  accessToken,
  admittedPerson,
  authenticateClient,
  claimsOf,
  discovery,
  idToken,
  issueCode,
  oidcProvider,
  personFromAccessToken,
  redeemCode,
} from "../services/oidc.js";

function withParams(base: string, params: Record<string, string | undefined>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
  return url.href;
}

const tokenError = (c: Context, error: string, description: string, status: 400 | 401 = 400) =>
  c.json({ error, error_description: description }, status, { pragma: "no-cache" });

async function userinfo(c: Context) {
  const p = await oidcProvider();
  if (!p) return c.json({ error: "Not found" }, 404);
  const auth = c.req.header("authorization") ?? "";
  const person = auth.startsWith("Bearer ")
    ? await personFromAccessToken(p, auth.slice(7).trim())
    : null;
  if (!person) {
    return c.json({ error: "invalid_token" }, 401, {
      "www-authenticate": 'Bearer error="invalid_token"',
    });
  }
  return c.json(claimsOf(person));
}

export const oidcRoutes = new Hono()
  .get("/.well-known/openid-configuration", async (c) => {
    const p = await oidcProvider();
    return p ? c.json(discovery(p)) : c.json({ error: "Not found" }, 404);
  })

  .get("/jwks", async (c) => {
    const p = await oidcProvider();
    return p ? c.json({ keys: [p.publicJwk] }) : c.json({ error: "Not found" }, 404);
  })

  .get("/authorize", async (c) => {
    const p = await oidcProvider();
    if (!p) return c.json({ error: "Not found" }, 404);
    const q = c.req.query();
    const client = q.client_id ? p.clients.get(q.client_id) : undefined;
    // Never redirect anywhere that isn't registered: an unknown client or address is an error page here.
    if (!client || !q.redirect_uri || !client.redirectUris.includes(q.redirect_uri)) {
      return c.json(
        { error: "invalid_request", error_description: "Unknown app or return address." },
        400,
      );
    }
    const back = (params: Record<string, string>) =>
      c.redirect(
        withParams(q.redirect_uri as string, { ...params, state: q.state, iss: p.issuer }),
      );

    if (q.response_type !== "code") return back({ error: "unsupported_response_type" });
    const scopes = (q.scope ?? "").split(" ").filter(Boolean);
    if (!scopes.includes("openid")) {
      return back({ error: "invalid_scope", error_description: "openid is required" });
    }
    // PKCE: S256 only. A challenge without a method means "plain", which isn't accepted.
    if (q.code_challenge !== undefined || q.code_challenge_method !== undefined) {
      if (!q.code_challenge || q.code_challenge_method !== "S256") {
        return back({ error: "invalid_request", error_description: "PKCE must use S256" });
      }
    }
    const promptNone = (q.prompt ?? "").split(" ").includes("none");
    // Where to come back to after the portal's sign-in or password page: this same request.
    const here = `${p.issuer}/authorize${new URL(c.req.url).search}`;

    const session = await readSession(c.req.raw.headers);
    if (!session) {
      if (promptNone) return back({ error: "login_required" });
      return c.redirect(`${config.webUrl}/sign-in?return=${encodeURIComponent(here)}`);
    }
    const { person } = session;
    if (!person.isAdmin) {
      log.warn(
        { event: "oidc.refused", client: client.id, person_id: person.id },
        "only a portal admin may sign in to this app",
      );
      return back({
        error: "access_denied",
        error_description: `Only a portal admin can sign in to ${client.name}.`,
      });
    }
    if (
      client.confirmAfterIdleMinutes &&
      !(await stillConfirmed(session, client.app, client.confirmAfterIdleMinutes))
    ) {
      if (promptNone) return back({ error: "interaction_required" });
      return c.redirect(`${config.webUrl}/confirm?return=${encodeURIComponent(here)}`);
    }

    const code = await issueCode({
      client,
      userId: person.id,
      sessionId: session.sessionId,
      redirectUri: q.redirect_uri,
      scope: scopes.join(" "),
      nonce: q.nonce,
      codeChallenge: q.code_challenge,
      authTime: session.signedInAt,
    });
    log.info(
      { event: "oidc.code_issued", client: client.id, person_id: person.id },
      "sign-in code issued",
    );
    return back({ code });
  })

  .post("/token", async (c) => {
    const p = await oidcProvider();
    if (!p) return c.json({ error: "Not found" }, 404);
    const body = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const { client, basic } = authenticateClient(p, c.req.header("authorization"), body);
    if (!client) {
      log.warn(
        { event: "oidc.bad_client" },
        "token request from an unknown client or wrong secret",
      );
      return c.json(
        { error: "invalid_client" },
        401,
        basic ? { "www-authenticate": 'Basic realm="homeportal"' } : {},
      );
    }
    if (body.grant_type !== "authorization_code") {
      return tokenError(c, "unsupported_grant_type", "Only authorization_code is supported.");
    }
    const str = (v: unknown) => (typeof v === "string" ? v : undefined);
    const code = str(body.code);
    const grant = code
      ? await redeemCode(code, client, str(body.redirect_uri), str(body.code_verifier))
      : null;
    if (!grant) return tokenError(c, "invalid_grant", "The code isn't valid (any more).");
    const person = await admittedPerson(grant.userId);
    if (!person) return tokenError(c, "invalid_grant", "This person can't sign in to this app.");

    log.info(
      { event: "oidc.tokens_issued", client: client.id, person_id: person.id },
      "signed in to an app",
    );
    return c.json(
      {
        access_token: await accessToken(p, client, person, grant.scope),
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_LIFETIME,
        id_token: await idToken(p, client, person, grant),
        scope: grant.scope,
      },
      200,
      { pragma: "no-cache" },
    );
  })

  .get("/userinfo", userinfo)
  .post("/userinfo", userinfo);
