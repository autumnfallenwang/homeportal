// OpenID Connect endpoints (ADR 0014), mounted at /api/oidc before the portal's own /api middleware: the apps call
// these from their servers (token, userinfo, keys), and the browser arrives at authorize from another site.
//
//   GET  /.well-known/openid-configuration
//   GET  /jwks
//   GET  /authorize      signed out → the portal's sign-in; not an admin → access_denied; the password needed
//                        again → the portal's /confirm; else a one-time code to the app's registered address
//   POST /token          authorization_code; refresh_token for a client that gets one (Grafana)
//   GET  /userinfo       (and POST) only while the sign-in is on: its portal session is still there (ADR 0015)
//   GET  /end-session    signing out of an app signs out of the portal too, when its ID token proves the sign-in
//                        came from this browser's portal session; then a short page signs this browser out of the
//                        other apps signed in to from that session (ADR 0016)

import { randomBytes } from "node:crypto";
import type { Context } from "hono";
import { Hono } from "hono";
import { auth } from "../auth.js";
import { config } from "../config.js";
import { log } from "../lib/logger.js";
import { readSession } from "../services/check.js";
import { stillConfirmed } from "../services/confirm.js";
import {
  accessToken,
  accessTokenSeconds,
  admittedPerson,
  appSignOuts,
  authenticateClient,
  claimsOf,
  discovery,
  idToken,
  issueCode,
  liveSignIn,
  oidcProvider,
  personFromAccessToken,
  readIdTokenHint,
  redeemCode,
  signInOfSession,
  startSignIn,
} from "../services/oidc.js";

function withParams(base: string, params: Record<string, string | undefined>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
  return url.href;
}

/** JSON inside a <script>: nothing in it can close the element. */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/** Text for an HTML attribute. */
const attr = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * "Signing out…": calls each app's own sign-out address from this browser (no-cors, with its cookies, which the app
 * reads because every home address is on the same site), waits for them or three seconds, then goes on to `done`.
 * The addresses come from the portal's configuration, never from the request.
 */
function signOutPage(c: Context, urls: string[], done: string) {
  const nonce = randomBytes(16).toString("base64");
  const origins = [...new Set(urls.map((u) => new URL(u).origin))].join(" ");
  c.header(
    "content-security-policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; connect-src ${origins}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  );
  c.header("referrer-policy", "no-referrer");
  return c.html(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Signing out</title>
<p style="font-family: system-ui, sans-serif; margin: 2rem">Signing out…</p>
<script nonce="${nonce}">
const urls = ${scriptJson(urls)};
const done = ${scriptJson(done)};
const calls = urls.map((url) =>
  fetch(url, { mode: "no-cors", credentials: "include", cache: "no-store" }).catch(() => {}),
);
const wait = new Promise((resolve) => setTimeout(resolve, 3000));
Promise.race([Promise.allSettled(calls), wait]).then(() => location.replace(done));
</script>
<noscript><p style="font-family: system-ui, sans-serif; margin: 2rem"><a href="${attr(done)}">Continue</a></p></noscript>
</html>
`);
}

const tokenError = (c: Context, error: string, description: string, status: 400 | 401 = 400) =>
  c.json({ error, error_description: description }, status, { pragma: "no-cache" });

async function userinfo(c: Context) {
  const p = await oidcProvider();
  if (!p) return c.json({ error: "Not found" }, 404);
  const bearer = c.req.header("authorization") ?? "";
  const found = bearer.startsWith("Bearer ")
    ? await personFromAccessToken(p, bearer.slice(7).trim())
    : null;
  if (!found) {
    return c.json({ error: "invalid_token" }, 401, {
      "www-authenticate": 'Bearer error="invalid_token"',
    });
  }
  // `exp`, the access token's: Argo CD keeps this answer for userInfoCacheExpiration only when it has an exp later
  // than that, and otherwise for as long as its ID token lasts, which would hide a sign-out for hours.
  return c.json({ ...claimsOf(found.person), exp: found.exp }, 200, {
    "cache-control": "no-store",
  });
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
    const str = (v: unknown) => (typeof v === "string" ? v : undefined);

    if (body.grant_type === "refresh_token" && client.refreshTokens) {
      const refreshToken = str(body.refresh_token);
      const live = refreshToken ? await liveSignIn(client.id, { refreshToken }) : null;
      if (!live) {
        log.info(
          { event: "oidc.sign_in_over", client: client.id, via: "refresh" },
          "an app tried to renew a sign-in that has ended",
        );
        return tokenError(c, "invalid_grant", "This sign-in has ended.");
      }
      // The refresh token stays the same (it is bound to this client's secret and ends with the portal session), so
      // it isn't sent again: the app keeps the one it has.
      return c.json(
        {
          access_token: await accessToken(p, client, live.signIn),
          token_type: "Bearer",
          expires_in: accessTokenSeconds(client),
          id_token: await idToken(p, client, live.person, live.signIn),
          scope: live.signIn.scope,
        },
        200,
        { pragma: "no-cache", "cache-control": "no-store" },
      );
    }
    if (body.grant_type !== "authorization_code") {
      return tokenError(
        c,
        "unsupported_grant_type",
        client.refreshTokens
          ? "Only authorization_code and refresh_token are supported."
          : "Only authorization_code is supported.",
      );
    }
    const code = str(body.code);
    const grant = code
      ? await redeemCode(code, client, str(body.redirect_uri), str(body.code_verifier))
      : null;
    if (!grant) return tokenError(c, "invalid_grant", "The code isn't valid (any more).");
    const person = await admittedPerson(grant.userId);
    if (!person) return tokenError(c, "invalid_grant", "This person can't sign in to this app.");
    const started = await startSignIn(client, grant);
    if (!started) return tokenError(c, "invalid_grant", "Signed out of the portal meanwhile.");

    log.info(
      { event: "oidc.tokens_issued", client: client.id, person_id: person.id },
      "signed in to an app",
    );
    return c.json(
      {
        access_token: await accessToken(p, client, started.signIn),
        token_type: "Bearer",
        expires_in: accessTokenSeconds(client),
        id_token: await idToken(p, client, person, started.signIn, grant.nonce),
        ...(started.refreshToken ? { refresh_token: started.refreshToken } : {}),
        scope: grant.scope,
      },
      200,
      { pragma: "no-cache", "cache-control": "no-store" },
    );
  })

  .get("/userinfo", userinfo)
  .post("/userinfo", userinfo)

  // OpenID Connect RP-Initiated Logout 1.0. The portal is signed out only when the ID token names a sign-in from this
  // browser's own portal session; otherwise nothing is signed out and the portal's front page shows who is signed in.
  .get("/end-session", async (c) => {
    const p = await oidcProvider();
    if (!p) return c.json({ error: "Not found" }, 404);
    const q = c.req.query();
    const hint = q.id_token_hint ? await readIdTokenHint(p, q.id_token_hint) : null;
    if (hint && q.client_id && q.client_id !== hint.client.id) {
      return c.json(
        { error: "invalid_request", error_description: "Wrong app for this token." },
        400,
      );
    }
    const client = hint?.client ?? (q.client_id ? p.clients.get(q.client_id) : undefined);
    const back = q.post_logout_redirect_uri;
    // As at authorize: never redirect anywhere that isn't registered.
    if (back !== undefined && !client?.postLogoutRedirectUris.includes(back)) {
      return c.json(
        { error: "invalid_request", error_description: "Unknown app or return address." },
        400,
      );
    }
    const done = back ? withParams(back, { state: q.state }) : `${config.webUrl}/`;

    const session = await readSession(c.req.raw.headers);
    if (!session) return c.redirect(done);
    const proven = hint ? await signInOfSession(hint.sid, session.sessionId) : null;
    if (!proven) {
      log.info(
        { event: "oidc.end_session_unproven", client: client?.id },
        "an app asked to sign out of the portal without proof; left signed in",
      );
      return c.redirect(`${config.webUrl}/`);
    }
    // The other apps signed in to from this session, read before signing out takes the sign-ins with it.
    const others = await appSignOuts(p, session.sessionId, proven.clientId);
    const { headers } = await auth.api.signOut({ headers: c.req.raw.headers, returnHeaders: true });
    for (const cookie of headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
    log.info(
      { event: "oidc.signed_out", client: proven.clientId, person_id: session.person.id },
      "signed out of the portal from an app",
    );
    return others.length ? signOutPage(c, others, done) : c.redirect(done);
  });
