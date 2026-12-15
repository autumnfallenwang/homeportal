// The portal's OpenID Connect provider (ADR 0014) against Postgres: what Argo CD and Grafana do, step by step.
import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import {
  createLocalJWKSet,
  decodeProtectedHeader,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
} from "jose";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { closeDb, db } from "./db/index.js";
import { apps, oidcCodes, sessions, users } from "./db/schema.js";
import { configureOidcForTests } from "./services/oidc.js";
import { ADMIN, addPerson, type browser, hasTestDb, resetDb, withAdmin } from "./test/db.js";

type Browser = ReturnType<typeof browser>;

const ISSUER = `${new URL(config.betterAuthUrl).origin}/api/oidc`;
const ARGO = {
  id: "argocd",
  name: "Argo CD",
  secret: randomBytes(24).toString("base64url"),
  redirectUris: ["http://argocd.test/auth/callback"],
  app: "argocd",
  confirmAfterIdleMinutes: 15,
  idTokenMinutes: 120,
};
const GRAFANA = {
  id: "grafana",
  name: "Grafana",
  secret: randomBytes(24).toString("base64url"),
  redirectUris: ["http://grafana.test/login/generic_oauth"],
  app: "grafana",
};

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
  afterAll(async () => {
    configureOidcForTests(null);
    await closeDb();
  });

  const authorizeUrl = (client: typeof ARGO | typeof GRAFANA, extra: Record<string, string> = {}) =>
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
  async function codeFor(who: Browser, client: typeof ARGO | typeof GRAFANA, extra = {}) {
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
  function token(
    client: typeof ARGO | typeof GRAFANA,
    fields: Record<string, string>,
    basic = false,
  ) {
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
      jwks_uri: `${ISSUER}/jwks`,
      response_types_supported: ["code"],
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
    expect(body).toMatchObject({ token_type: "Bearer", expires_in: 3600 });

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

    const info = await app.request("/api/oidc/userinfo", {
      headers: { authorization: `Bearer ${body.access_token}` },
    });
    expect(info.status).toBe(200);
    expect(await info.json()).toMatchObject({ sub: me?.id, groups: ["portal-admin"] });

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

    const refresh = await token(GRAFANA, { code: "x" });
    expect(refresh.status).toBe(400);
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

  it("★ Argo CD asks for the password again after 15 minutes; Grafana doesn't", async () => {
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
});
