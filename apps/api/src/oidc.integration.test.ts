// The portal's OpenID Connect provider (ADRs 0014, 0015, 0018) against Postgres: what Argo CD and Grafana do, step by step.
import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import {
  createLocalJWKSet,
  decodeJwt,
  decodeProtectedHeader,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
  SignJWT,
} from "jose";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { closeDb, db } from "./db/index.js";
import { apps, confirmations, oidcCodes, oidcSignIns, sessions, users } from "./db/schema.js";
import { configureOidcForTests } from "./services/oidc.js";
import { ADMIN, addPerson, browser, hasTestDb, resetDb, withAdmin } from "./test/db.js";

type Browser = ReturnType<typeof browser>;

const ISSUER = `${new URL(config.betterAuthUrl).origin}/api/oidc`;
const ARGO = {
  id: "argocd",
  name: "Argo CD",
  secret: randomBytes(24).toString("base64url"),
  redirectUris: ["http://argocd.test/auth/callback"],
  app: "argocd",
  idTokenMinutes: 120,
  postLogoutRedirectUris: ["http://argocd.test"],
  logoutUri: "http://argocd.test/auth/logout",
};
const GRAFANA = {
  id: "grafana",
  name: "Grafana",
  secret: randomBytes(24).toString("base64url"),
  redirectUris: ["http://grafana.test/login/generic_oauth"],
  app: "grafana",
  accessTokenMinutes: 1,
  refreshTokens: true,
  postLogoutRedirectUris: ["http://grafana.test/login"],
  logoutUri: "http://grafana.test/logout",
};
type Client = typeof ARGO | typeof GRAFANA;
interface Tokens {
  access_token: string;
  id_token: string;
  refresh_token?: string;
  expires_in: number;
}

describe.skipIf(!hasTestDb)("OpenID Connect provider (integration)", () => {
  const app = createApp();
  let admin: Browser;
  beforeEach(async () => {
    await resetDb();
    await db.execute(sql`TRUNCATE oidc_codes`);
    await db
      .insert(apps)
      .values({ key: "argocd", name: "Argo CD", url: "http://argocd.test", kind: "link" });
    configureOidcForTests([ARGO, GRAFANA]);
    admin = await withAdmin(app);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(async () => {
    configureOidcForTests(null);
    await closeDb();
  });

  const authorizeUrl = (client: Client, extra: Record<string, string> = {}) =>
    `/api/oidc/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: client.id,
      redirect_uri: client.redirectUris[0] ?? "",
      scope: "openid profile email groups",
      state: "st-1",
      nonce: "n-1",
      ...extra,
    })}`;

  const location = (res: Response) => new URL(res.headers.get("location") ?? "http://none/");

  /** Through authorize to a code, for a browser that will be let straight in. */
  async function codeFor(who: Browser, client: Client, extra = {}) {
    const res = await who.get(authorizeUrl(client, extra));
    expect(res.status).toBe(302);
    const to = location(res);
    expect(`${to.origin}${to.pathname}`).toBe(client.redirectUris[0]);
    expect(to.searchParams.get("state")).toBe("st-1");
    expect(to.searchParams.get("iss")).toBe(ISSUER);
    const code = to.searchParams.get("code");
    if (!code) throw new Error(`no code: ${to.href}`);
    return code;
  }

  /** The app's server asking for tokens: no cookie, no Origin. */
  function token(client: Client, fields: Record<string, string>, basic = false) {
    const body = new URLSearchParams({ grant_type: "authorization_code", ...fields });
    const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
    if (basic) {
      headers.authorization = `Basic ${Buffer.from(
        `${encodeURIComponent(client.id)}:${encodeURIComponent(client.secret)}`,
      ).toString("base64")}`;
    } else {
      body.set("client_id", client.id);
      body.set("client_secret", client.secret);
    }
    return app.request("/api/oidc/token", { method: "POST", headers, body });
  }

  /** Signed in to an app: its tokens, as the app's server receives them. */
  async function signInTo(who: Browser, client: Client): Promise<Tokens> {
    const code = await codeFor(who, client);
    const res = await token(client, { code, redirect_uri: client.redirectUris[0] ?? "" });
    expect(res.status).toBe(200);
    return (await res.json()) as Tokens;
  }

  const userinfo = (accessToken: string) =>
    app.request("/api/oidc/userinfo", { headers: { authorization: `Bearer ${accessToken}` } });

  const refresh = (client: Client, refreshToken: string) =>
    token(client, { grant_type: "refresh_token", refresh_token: refreshToken });

  const endSession = (who: Browser | null, params: Record<string, string>) => {
    const path = `/api/oidc/end-session?${new URLSearchParams(params)}`;
    return who ? who.get(path) : app.request(path);
  };

  async function keys() {
    const res = await app.request("/api/oidc/jwks");
    return createLocalJWKSet((await res.json()) as { keys: [] });
  }

  it("publishes its metadata and one signing key; off without clients", async () => {
    const meta = (await (
      await app.request("/api/oidc/.well-known/openid-configuration")
    ).json()) as Record<string, unknown>;
    expect(meta).toMatchObject({
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      userinfo_endpoint: `${ISSUER}/userinfo`,
      end_session_endpoint: `${ISSUER}/end-session`,
      jwks_uri: `${ISSUER}/jwks`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      id_token_signing_alg_values_supported: ["RS256"],
    });
    const jwks = (await (await app.request("/api/oidc/jwks")).json()) as {
      keys: Array<Record<string, string>>;
    };
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]).toMatchObject({ kty: "RSA", alg: "RS256", use: "sig" });
    expect(jwks.keys[0]?.d).toBeUndefined();

    // The key as the cluster Secret holds it: one line, base64 of the PEM.
    const { privateKey } = await generateKeyPair("RS256", { extractable: true });
    const pem = await exportPKCS8(privateKey);
    configureOidcForTests([GRAFANA], Buffer.from(pem).toString("base64"));
    const oneLine = (await (await app.request("/api/oidc/jwks")).json()) as { keys: unknown[] };
    expect(oneLine.keys).toHaveLength(1);
    const code = await codeFor(admin, GRAFANA);
    expect(
      (await token(GRAFANA, { code, redirect_uri: GRAFANA.redirectUris[0] ?? "" })).status,
    ).toBe(200);

    configureOidcForTests(null);
    expect((await app.request("/api/oidc/.well-known/openid-configuration")).status).toBe(404);
    expect((await admin.get(authorizeUrl(GRAFANA))).status).toBe(404);
  });

  it("★ never redirects to an unknown app or an unregistered address", async () => {
    for (const url of [
      authorizeUrl(GRAFANA, { client_id: "nobody" }),
      authorizeUrl(GRAFANA, { redirect_uri: "http://evil.test/login/generic_oauth" }),
      authorizeUrl(GRAFANA, { redirect_uri: "http://grafana.test/login/generic_oauth/../x" }),
    ]) {
      const res = await admin.get(url);
      expect(res.status).toBe(400);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("★ signed out → the portal's sign-in, coming back to this same request", async () => {
    const res = await app.request(authorizeUrl(GRAFANA));
    expect(res.status).toBe(302);
    const to = location(res);
    expect(`${to.origin}${to.pathname}`).toBe(`${config.webUrl}/sign-in`);
    const back = to.searchParams.get("return") ?? "";
    expect(back).toBe(`${ISSUER}${authorizeUrl(GRAFANA).replace("/api/oidc", "")}`);
    const target = (await (
      await admin.get(`/api/public/return-target?url=${encodeURIComponent(back)}`)
    ).json()) as { target: unknown };
    expect(target.target).toEqual({ url: back, name: "Grafana", key: "grafana" });

    const forged = back.replace(
      encodeURIComponent(GRAFANA.redirectUris[0] ?? ""),
      "http%3A%2F%2Fevil.test",
    );
    const none = (await (
      await admin.get(`/api/public/return-target?url=${encodeURIComponent(forged)}`)
    ).json()) as { target: unknown };
    expect(none.target).toBeNull();

    const silent = await app.request(authorizeUrl(GRAFANA, { prompt: "none" }));
    expect(location(silent).searchParams.get("error")).toBe("login_required");
  });

  it("★ only a portal admin: anyone else goes back to the app with access_denied", async () => {
    const sam = await addPerson(app, admin, {
      name: "Sam",
      email: "sam@example.com",
      access: [{ app: "homework", role: "child" }],
    });
    const res = await sam.browser.get(authorizeUrl(GRAFANA));
    const to = location(res);
    expect(to.searchParams.get("error")).toBe("access_denied");
    expect(to.searchParams.get("code")).toBeNull();
    expect(to.searchParams.get("state")).toBe("st-1");
    expect(await db.select().from(oidcCodes)).toHaveLength(0);
  });

  it("★ the code flow end to end: ID token signed and right, userinfo from the access token only", async () => {
    const code = await codeFor(admin, GRAFANA);
    const [row] = await db.select().from(oidcCodes);
    expect(row?.codeHash).not.toBe(code);

    const res = await token(GRAFANA, { code, redirect_uri: GRAFANA.redirectUris[0] ?? "" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, string | number>;
    expect(body).toMatchObject({ token_type: "Bearer", expires_in: 60 });
    expect(typeof body.refresh_token).toBe("string");

    const [me] = await db.select().from(users).where(eq(users.email, ADMIN.email));
    const { payload, protectedHeader } = await jwtVerify(String(body.id_token), await keys(), {
      issuer: ISSUER,
      audience: "grafana",
    });
    expect(protectedHeader.alg).toBe("RS256");
    expect(payload).toMatchObject({
      sub: me?.id,
      name: ADMIN.name,
      email: ADMIN.email,
      preferred_username: ADMIN.email,
      groups: ["portal-admin"],
      nonce: "n-1",
    });
    expect(payload.exp).toBe((payload.iat ?? 0) + 60 * 60);
    expect(typeof payload.jti).toBe("string");
    const [signIn] = await db.select().from(oidcSignIns);
    expect(payload.sid).toBe(signIn?.id);
    expect(signIn?.refreshTokenHash).not.toBe(body.refresh_token);

    const info = await userinfo(String(body.access_token));
    expect(info.status).toBe(200);
    const claims = (await info.json()) as Record<string, unknown>;
    expect(claims).toMatchObject({ sub: me?.id, groups: ["portal-admin"] });
    // The access token's end, so that Argo CD keeps this answer for a minute only.
    const access = await jwtVerify(String(body.access_token), await keys(), { issuer: ISSUER });
    expect(access.payload.exp).toBe((access.payload.iat ?? 0) + 60);
    expect(claims.exp).toBe(access.payload.exp);

    // An ID token is not an access token.
    const wrong = await app.request("/api/oidc/userinfo", {
      headers: { authorization: `Bearer ${body.id_token}` },
    });
    expect(wrong.status).toBe(401);
    expect(decodeProtectedHeader(String(body.access_token)).typ).toBe("at+jwt");
  });

  it("★ a code works once, for its app and address, within a minute; a wrong secret gets nothing", async () => {
    const redirect = GRAFANA.redirectUris[0] ?? "";
    const code = await codeFor(admin, GRAFANA);
    const bad = await app.request("/api/oidc/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirect,
        client_id: "grafana",
        client_secret: "not-the-secret-not-the-secret-not-the-secret",
      }),
    });
    expect(bad.status).toBe(401);
    expect(((await bad.json()) as { error: string }).error).toBe("invalid_client");

    expect((await token(GRAFANA, { code, redirect_uri: redirect }, true)).status).toBe(200);
    const again = await token(GRAFANA, { code, redirect_uri: redirect });
    expect(again.status).toBe(400);
    expect(((await again.json()) as { error: string }).error).toBe("invalid_grant");

    const forArgo = await codeFor(admin, GRAFANA);
    expect((await token(ARGO, { code: forArgo, redirect_uri: redirect })).status).toBe(400);

    const otherAddress = await codeFor(admin, GRAFANA);
    expect(
      (await token(GRAFANA, { code: otherAddress, redirect_uri: "http://grafana.test/other" }))
        .status,
    ).toBe(400);

    const late = await codeFor(admin, GRAFANA);
    await db.update(oidcCodes).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await token(GRAFANA, { code: late, redirect_uri: redirect })).status).toBe(400);

    const noCode = await token(GRAFANA, { code: "x" });
    expect(noCode.status).toBe(400);
  });

  it("★ PKCE S256: the verifier must match; plain isn't accepted", async () => {
    const redirect = GRAFANA.redirectUris[0] ?? "";
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const pkce = { code_challenge: challenge, code_challenge_method: "S256" };

    const missing = await codeFor(admin, GRAFANA, pkce);
    expect((await token(GRAFANA, { code: missing, redirect_uri: redirect })).status).toBe(400);
    const wrongOne = await codeFor(admin, GRAFANA, pkce);
    expect(
      (
        await token(GRAFANA, {
          code: wrongOne,
          redirect_uri: redirect,
          code_verifier: `${verifier}x`,
        })
      ).status,
    ).toBe(400);
    const right = await codeFor(admin, GRAFANA, pkce);
    expect(
      (await token(GRAFANA, { code: right, redirect_uri: redirect, code_verifier: verifier }))
        .status,
    ).toBe(200);

    const plain = await admin.get(authorizeUrl(GRAFANA, { code_challenge: verifier }));
    expect(location(plain).searchParams.get("error")).toBe("invalid_request");
  });

  it("refuses other response types and requests without openid", async () => {
    const t = await admin.get(authorizeUrl(GRAFANA, { response_type: "token" }));
    expect(location(t).searchParams.get("error")).toBe("unsupported_response_type");
    const noOpenid = await admin.get(authorizeUrl(GRAFANA, { scope: "profile email" }));
    expect(location(noOpenid).searchParams.get("error")).toBe("invalid_scope");
  });

  it("★ a portal session is enough for Argo CD and Grafana: no password again (ADR 0018)", async () => {
    // Signed in an hour ago, and "locked" as the password-again rule would have it: neither app cares.
    await db.update(sessions).set({ createdAt: new Date(Date.now() - 60 * 60_000) });
    const [session] = await db.select({ id: sessions.id }).from(sessions);
    if (!session) throw new Error("no session");
    await db
      .insert(confirmations)
      .values({ sessionId: session.id, appKey: "argocd", lastUsedAt: null });

    await codeFor(admin, ARGO);
    await codeFor(admin, GRAFANA);
    expect(
      location(await admin.get(authorizeUrl(ARGO, { prompt: "none" }))).searchParams.get("code"),
    ).toBeTruthy();
  });

  it("a client set to ask for the password again would send people there (none is, ADR 0018)", async () => {
    configureOidcForTests([{ ...ARGO, confirmAfterIdleMinutes: 15 }, GRAFANA]);
    // Signed in an hour ago, nothing given since.
    await db.update(sessions).set({ createdAt: new Date(Date.now() - 60 * 60_000) });

    expect(location(await admin.get(authorizeUrl(GRAFANA))).searchParams.get("code")).toBeTruthy();

    const res = await admin.get(authorizeUrl(ARGO));
    const to = location(res);
    expect(`${to.origin}${to.pathname}`).toBe(`${config.webUrl}/confirm`);
    const back = to.searchParams.get("return") ?? "";
    const target = (await (
      await admin.get(`/api/public/return-target?url=${encodeURIComponent(back)}`)
    ).json()) as { target: { key: string; name: string } };
    expect(target.target).toMatchObject({ key: "argocd", name: "Argo CD" });

    const silent = await admin.get(authorizeUrl(ARGO, { prompt: "none" }));
    expect(location(silent).searchParams.get("error")).toBe("interaction_required");

    expect(
      (await admin.post("/api/confirm", { app: "argocd", password: "wrong one" })).status,
    ).toBe(400);
    expect(
      (await admin.post("/api/confirm", { app: "argocd", password: ADMIN.password })).status,
    ).toBe(200);
    await codeFor(admin, ARGO);
  });

  it("only an admin can give the password again for Argo CD", async () => {
    const sam = await addPerson(app, admin, { name: "Sam", email: "sam@example.com" });
    const res = await sam.browser.post("/api/confirm", {
      app: "argocd",
      password: "staple battery horse",
    });
    expect(res.status).toBe(403);
  });

  it("★ someone paused between the code and the tokens gets nothing, and their access token stops", async () => {
    const redirect = GRAFANA.redirectUris[0] ?? "";
    const first = await codeFor(admin, GRAFANA);
    const tokens = (await (
      await token(GRAFANA, { code: first, redirect_uri: redirect })
    ).json()) as {
      access_token: string;
    };
    const second = await codeFor(admin, GRAFANA);
    await db.update(users).set({ isAdmin: false }).where(eq(users.email, ADMIN.email));
    expect((await token(GRAFANA, { code: second, redirect_uri: redirect })).status).toBe(400);
    const info = await app.request("/api/oidc/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    expect(info.status).toBe(401);
  });

  it("★ their use keeps the portal session going; 7 days unused ends both apps (ADR 0019)", async () => {
    const argo = await signInTo(admin, ARGO);
    const grafana = await signInTo(admin, GRAFANA);
    // Argo CD's userinfo and Grafana's refresh are someone using them: that counts as use.
    await db.update(sessions).set({ lastActiveAt: new Date(Date.now() - 6 * 86_400_000) });
    expect((await userinfo(argo.access_token)).status).toBe(200);
    const [row] = await db.select({ at: sessions.lastActiveAt }).from(sessions);
    expect(Date.now() - (row?.at.getTime() ?? 0)).toBeLessThan(60_000);
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(200);

    await db.update(sessions).set({ lastActiveAt: new Date(Date.now() - 8 * 86_400_000) });
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(400);
    expect((await userinfo(argo.access_token)).status).toBe(401);
    expect(await db.select().from(sessions)).toEqual([]);
    expect(await db.select().from(oidcSignIns)).toEqual([]);
  });

  it("★ signing out of the portal ends both apps' sign-ins: userinfo refuses, refresh refuses", async () => {
    const argo = await signInTo(admin, ARGO);
    const grafana = await signInTo(admin, GRAFANA);
    expect((await userinfo(argo.access_token)).status).toBe(200);
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(200);

    expect((await admin.post("/api/sign-out")).status).toBe(200);
    expect(await db.select().from(oidcSignIns)).toHaveLength(0);

    const info = await userinfo(argo.access_token);
    expect(info.status).toBe(401);
    expect(info.headers.get("www-authenticate")).toContain("invalid_token");
    const renewed = await refresh(GRAFANA, grafana.refresh_token ?? "");
    expect(renewed.status).toBe(400);
    expect(((await renewed.json()) as { error: string }).error).toBe("invalid_grant");
  });

  it("★ a session that has run out, or a person no longer let in, ends the sign-ins too", async () => {
    const grafana = await signInTo(admin, GRAFANA);
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(400);
    expect((await userinfo(grafana.access_token)).status).toBe(401);

    await db.update(sessions).set({ expiresAt: new Date(Date.now() + 60 * 60_000) });
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(200);
    await db.update(users).set({ status: "paused" }).where(eq(users.email, ADMIN.email));
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(400);
  });

  it("★ refresh: new tokens for the same sign-in; only for the app that got the token, and only if it gets them", async () => {
    const grafana = await signInTo(admin, GRAFANA);
    const first = await jwtVerify(grafana.id_token, await keys(), { issuer: ISSUER });

    const res = await refresh(GRAFANA, grafana.refresh_token ?? "");
    expect(res.status).toBe(200);
    const renewed = (await res.json()) as Tokens;
    expect(renewed.expires_in).toBe(60);
    // Not sent again: Grafana keeps the one it has.
    expect(renewed.refresh_token).toBeUndefined();
    const { payload } = await jwtVerify(renewed.id_token, await keys(), {
      issuer: ISSUER,
      audience: "grafana",
    });
    expect(payload.sid).toBe(first.payload.sid);
    expect(payload.auth_time).toBe(first.payload.auth_time);
    expect(payload.nonce).toBeUndefined();
    expect((await userinfo(renewed.access_token)).status).toBe(200);
    // Still good after use: it ends with the portal session, not on use.
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(200);

    expect((await refresh(GRAFANA, "not-a-refresh-token")).status).toBe(400);
    const argo = await signInTo(admin, ARGO);
    expect(argo.refresh_token).toBeUndefined();
    // Argo CD gets none, and can't use Grafana's.
    const stolen = await refresh(ARGO, grafana.refresh_token ?? "");
    expect(stolen.status).toBe(400);
    expect(((await stolen.json()) as { error: string }).error).toBe("unsupported_grant_type");
    // An access token names its app: Grafana's sign-in isn't Argo CD's.
    expect((await userinfo(argo.access_token)).status).toBe(200);
    const [argoRow] = await db.select().from(oidcSignIns).where(eq(oidcSignIns.clientId, "argocd"));
    await db
      .update(oidcSignIns)
      .set({ clientId: "grafana" })
      .where(eq(oidcSignIns.id, argoRow?.id ?? ""));
    expect((await userinfo(argo.access_token)).status).toBe(401);
  });

  it("★ signing out of an app signs out of the portal, then this browser out of the other app (ADR 0016)", async () => {
    const grafana = await signInTo(admin, GRAFANA);
    const argo = await signInTo(admin, ARGO);

    const res = await endSession(admin, {
      id_token_hint: argo.id_token,
      post_logout_redirect_uri: "http://argocd.test",
      state: "bye",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.getSetCookie().join("\n")).toMatch(/max-age=0/i);
    expect((await admin.get("/api/me")).status).toBe(401);
    expect(await db.select().from(sessions)).toHaveLength(0);
    // The other app: its renewals stop now, and the page signs this browser out of it at once.
    expect((await refresh(GRAFANA, grafana.refresh_token ?? "")).status).toBe(400);
    const page = await res.text();
    expect(page).toContain('const urls = ["http://grafana.test/logout"];');
    expect(page).not.toContain("http://argocd.test/auth/logout");
    expect(page).toContain('const done = "http://argocd.test/?state=bye";');
    const csp = res.headers.get("content-security-policy") ?? "";
    const nonce = /script-src 'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(page).toContain(`<script nonce="${nonce}">`);
    expect(csp).toContain("connect-src http://grafana.test;");
    expect(csp).toContain("default-src 'none'");

    // Already signed out: straight back.
    const again = await endSession(admin, {
      id_token_hint: grafana.id_token,
      post_logout_redirect_uri: "http://grafana.test/login",
    });
    expect(again.status).toBe(302);
    expect(location(again).href).toBe("http://grafana.test/login");
  });

  it("signing out of the only app signed in to goes straight back to it", async () => {
    const argo = await signInTo(admin, ARGO);
    const res = await endSession(admin, {
      id_token_hint: argo.id_token,
      post_logout_redirect_uri: "http://argocd.test",
      state: "bye",
    });
    expect(res.status).toBe(302);
    expect(location(res).href).toBe("http://argocd.test/?state=bye");
    expect((await admin.get("/api/me")).status).toBe(401);
  });

  it("★ the signing-out page can't be turned into a script or a link elsewhere", async () => {
    // Even a configured address that would close the script stays inside it.
    configureOidcForTests([
      ARGO,
      { ...GRAFANA, logoutUri: "http://grafana.test/logout?x=</script><script>alert(2)</script>" },
    ]);
    await signInTo(admin, GRAFANA);
    const argo = await signInTo(admin, ARGO);
    const res = await endSession(admin, {
      id_token_hint: argo.id_token,
      post_logout_redirect_uri: "http://argocd.test",
      state: '"></a></script><script>alert(1)</script>\u2028',
    });
    const page = await res.text();
    expect(page.match(/<script/g)).toHaveLength(1);
    expect(page).not.toContain("alert(1)</script>");
    expect(page).not.toContain("alert(2)</script>");
    const done = /const done = (".*");/.exec(page)?.[1] ?? "";
    expect(new URL(JSON.parse(done) as string).origin).toBe("http://argocd.test");
  });

  it("★ the portal's sign-out names the apps signed in to from that session, to sign out of too", async () => {
    await signInTo(admin, GRAFANA);
    await signInTo(admin, GRAFANA);
    await signInTo(admin, ARGO);
    const other = browser(app);
    expect((await other.post("/api/public/sign-in", ADMIN)).status).toBe(200);

    // Another browser of the same person signed in to nothing: it names none of the first one's.
    expect(await (await other.post("/api/sign-out")).json()).toEqual({ ok: true, appSignOuts: [] });
    const res = await admin.post("/api/sign-out");
    expect(await res.json()).toEqual({
      ok: true,
      appSignOuts: ["http://argocd.test/auth/logout", "http://grafana.test/logout"],
    });

    // An app without a sign-out address isn't named.
    configureOidcForTests([ARGO, { ...GRAFANA, logoutUri: undefined }]);
    const third = browser(app);
    expect((await third.post("/api/public/sign-in", ADMIN)).status).toBe(200);
    await signInTo(third, GRAFANA);
    await signInTo(third, ARGO);
    expect(
      ((await (await third.post("/api/sign-out")).json()) as { appSignOuts: string[] }).appSignOuts,
    ).toEqual(["http://argocd.test/auth/logout"]);
  });

  it("★ end-session never redirects to an unregistered address", async () => {
    const grafana = await signInTo(admin, GRAFANA);
    for (const params of <Record<string, string>[]>[
      { id_token_hint: grafana.id_token, post_logout_redirect_uri: "http://evil.test/" },
      { id_token_hint: grafana.id_token, post_logout_redirect_uri: "http://argocd.test" },
      { post_logout_redirect_uri: "http://grafana.test/login" },
      { client_id: "nobody", post_logout_redirect_uri: "http://grafana.test/login" },
      { client_id: "argocd", id_token_hint: grafana.id_token },
    ]) {
      const res = await endSession(admin, params);
      expect(res.status).toBe(400);
      expect(res.headers.get("location")).toBeNull();
    }
    expect((await admin.get("/api/me")).status).toBe(200);
    // With client_id instead of a hint, the address is checked against that app.
    const noHint = await endSession(null, {
      client_id: "grafana",
      post_logout_redirect_uri: "http://grafana.test/login",
    });
    expect(location(noHint).href).toBe("http://grafana.test/login");
  });

  it("★ without proof from this browser's own session, the portal stays signed in", async () => {
    const grafana = await signInTo(admin, GRAFANA);
    // The same person in another browser.
    const other = browser(app);
    expect((await other.post("/api/public/sign-in", ADMIN)).status).toBe(200);
    const otherGrafana = await signInTo(other, GRAFANA);

    const { privateKey } = await generateKeyPair("RS256", { extractable: true });
    const forged = await new SignJWT(decodeJwt(grafana.id_token))
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .sign(privateKey);
    for (const params of <Record<string, string>[]>[
      {},
      { client_id: "grafana" },
      { id_token_hint: forged },
      { id_token_hint: otherGrafana.id_token },
      { id_token_hint: grafana.access_token },
    ]) {
      const res = await endSession(admin, params);
      expect(res.status).toBe(302);
      expect(location(res).href).toBe(`${config.webUrl}/`);
      expect(res.headers.getSetCookie()).toHaveLength(0);
    }
    expect((await admin.get("/api/me")).status).toBe(200);
    expect((await other.get("/api/me")).status).toBe(200);

    // An ID token that has run out still proves it: Argo CD's lasts two hours, the portal session much longer.
    vi.useFakeTimers({ now: Date.now() + 3 * 60 * 60_000, toFake: ["Date"] });
    const late = await endSession(other, { id_token_hint: otherGrafana.id_token });
    expect(location(late).href).toBe(`${config.webUrl}/`);
    expect((await other.get("/api/me")).status).toBe(401);
    expect((await admin.get("/api/me")).status).toBe(200);
  });
});
