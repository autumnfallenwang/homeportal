// The portal as a small OpenID Connect provider (ADR 0014), for the two apps that sign in with their own OIDC
// support instead of @homeportal/client: Argo CD and Grafana. Only what they use:
//
//   - the authorization code flow, for registered clients with a secret (PKCE S256 when the client sends it);
//   - ID tokens and access tokens signed RS256 with the portal's key, published at the JWKS endpoint;
//   - only a portal admin gets a code; an app can ask for the password again (the portal's /confirm page);
//   - each app sign-in belongs to the portal session it came from (ADR 0015): signing out of the portal ends it, and
//     signing out of the app can sign out of the portal (end_session_endpoint);
//   - signing out in a browser also calls, from that browser, the own sign-out address of each app signed in to from
//     its portal session, so they end at once (ADR 0016). The minute of ADR 0015 stays for every other way a session ends.
//
// The clients and the key come from the environment (OIDC_CLIENTS, OIDC_SIGNING_KEY, both in the cluster Secret).
// Without them the provider is off and its endpoints answer 404.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import {
  calculateJwkThumbprint,
  compactVerify,
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  importJWK,
  importPKCS8,
  type JWK,
  jwtVerify,
  SignJWT,
} from "jose";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { oidcCodes, oidcSignIns, sessions, users } from "../db/schema.js";
import { log } from "../lib/logger.js";
import { keepAlive } from "./session-life.js";

export const OidcClient = z.object({
  /** `client_id`. */
  id: z.string().regex(/^[a-z0-9-]{2,40}$/),
  /** As the portal's pages show it ("Open Argo CD"). */
  name: z.string().min(1).max(60),
  /** `client_secret`: long and random. */
  secret: z.string().min(32),
  /** Exact `redirect_uri` values; nothing else is accepted. */
  redirectUris: z.array(z.url()).min(1),
  /** The portal app it belongs to: its link on the front page, and where "password again" is kept. */
  app: z.string().min(1),
  /** Ask for the password again when it wasn't given (or this app used) for this long. Unset: never. */
  confirmAfterIdleMinutes: z.number().int().min(1).max(1440).optional(),
  /** How long its ID tokens last. Argo CD keeps you signed in for as long as its ID token is valid. */
  idTokenMinutes: z.number().int().min(5).max(1440).default(60),
  /**
   * How long its access tokens last; unset: as long as its ID tokens. Argo CD calls userinfo with one for as long as
   * its sign-in lasts; Grafana renews a short one with its refresh token, which is how it learns of a sign-out.
   */
  accessTokenMinutes: z.number().int().min(1).max(1440).optional(),
  /** Give it a refresh token, good for as long as the portal session it came from. */
  refreshTokens: z.boolean().default(false),
  /** Exact `post_logout_redirect_uri` values for the end-session endpoint. */
  postLogoutRedirectUris: z.array(z.url()).default([]),
  /**
   * The app's own sign-out address (Argo CD `/auth/logout`, Grafana `/logout`). Signing out in a browser calls it from
   * that browser, which sends the app its cookie: the app ends its session at once (ADR 0016).
   */
  logoutUri: z.url().optional(),
});
export type OidcClient = z.infer<typeof OidcClient>;

/** Everyone who may sign in to these apps: today, a portal admin only. */
export const ADMIN_GROUP = "portal-admin";

const CODE_SECONDS = 60;
const ALG = "RS256";

type PrivateKey = Awaited<ReturnType<typeof importPKCS8>>;

interface Provider {
  issuer: string;
  clients: Map<string, OidcClient>;
  key: PrivateKey;
  /** For checking the access tokens it issued: jose verifies with the public half only. */
  publicKey: Awaited<ReturnType<typeof importJWK>>;
  publicJwk: JWK;
}

let provider: Promise<Provider | null> | undefined;

/** `${portal API}/api/oidc`. The API's ingress already routes /api. */
export const issuer = () => `${new URL(config.betterAuthUrl).origin}/api/oidc`;

async function load(
  clientsJson: string | undefined,
  keyPem: string | undefined,
): Promise<Provider | null> {
  if (!clientsJson?.trim()) return null;
  let clients: OidcClient[];
  try {
    clients = z.array(OidcClient).parse(JSON.parse(clientsJson));
  } catch (err) {
    log.error(
      { event: "oidc.config_error", err },
      "OIDC_CLIENTS isn't valid; the OIDC provider is off",
    );
    return null;
  }
  let pem = keyPem;
  if (!pem?.trim()) {
    if (process.env.NODE_ENV !== "test") {
      log.error(
        { event: "oidc.config_error" },
        "OIDC_SIGNING_KEY is missing; the OIDC provider is off",
      );
      return null;
    }
    const { privateKey } = await generateKeyPair(ALG, { extractable: true });
    pem = await exportPKCS8(privateKey);
  }
  // One line in an env file: base64 of the PEM. The PEM itself works too.
  if (!pem.includes("BEGIN")) pem = Buffer.from(pem.trim(), "base64").toString("utf8");
  const key = await importPKCS8(pem, ALG, { extractable: true });
  const { d: _d, p: _p, q: _q, dp: _dp, dq: _dq, qi: _qi, ...publicPart } = await exportJWK(key);
  const kid = await calculateJwkThumbprint(publicPart);
  log.info(
    { event: "oidc.ready", clients: clients.map((c) => c.id) },
    "OIDC provider on for its clients",
  );
  return {
    issuer: issuer(),
    clients: new Map(clients.map((c) => [c.id, c])),
    key,
    publicKey: await importJWK(publicPart, ALG),
    publicJwk: { ...publicPart, kid, alg: ALG, use: "sig" },
  };
}

/** The provider, or null when it isn't configured. */
export function oidcProvider(): Promise<Provider | null> {
  provider ??= load(process.env.OIDC_CLIENTS, process.env.OIDC_SIGNING_KEY);
  return provider;
}

/** Is this portal app one that an OIDC client signs in to? */
export async function isOidcApp(appKey: string): Promise<boolean> {
  const p = await oidcProvider();
  return p ? [...p.clients.values()].some((c) => c.app === appKey) : false;
}

/** Tests set the clients (and a key, or one is made). */
export function configureOidcForTests(clients: unknown[] | null, keyPem?: string): void {
  provider = clients ? load(JSON.stringify(clients), keyPem) : Promise.resolve(null);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sha256 = (value: string) => createHash("sha256").update(value).digest();
const sha256Url = (value: string) => createHash("sha256").update(value).digest("base64url");

/** Constant-time: a wrong secret takes as long as a right one. */
function sameSecret(given: string, expected: string): boolean {
  return timingSafeEqual(sha256(given), sha256(expected));
}

/**
 * The client a token request comes from, by `client_secret_basic` (Authorization: Basic, form-encoded parts) or
 * `client_secret_post`. Null when it doesn't prove itself.
 */
export function authenticateClient(
  p: Provider,
  authorization: string | undefined,
  body: Record<string, unknown>,
): { client: OidcClient | null; basic: boolean } {
  let id: string | undefined;
  let secret: string | undefined;
  const basic = authorization?.startsWith("Basic ") ?? false;
  if (basic && authorization) {
    const decoded = Buffer.from(authorization.slice(6), "base64").toString("utf8");
    const at = decoded.indexOf(":");
    if (at > 0) {
      try {
        id = decodeURIComponent(decoded.slice(0, at).replace(/\+/g, " "));
        secret = decodeURIComponent(decoded.slice(at + 1).replace(/\+/g, " "));
      } catch {
        id = undefined;
      }
    }
  } else if (typeof body.client_id === "string" && typeof body.client_secret === "string") {
    id = body.client_id;
    secret = body.client_secret;
  }
  const client = id ? p.clients.get(id) : undefined;
  if (!client || secret === undefined || !sameSecret(secret, client.secret))
    return { client: null, basic };
  return { client, basic };
}

export interface CodeGrant {
  client: OidcClient;
  userId: string;
  sessionId: string;
  redirectUri: string;
  scope: string;
  nonce: string | undefined;
  codeChallenge: string | undefined;
  authTime: Date;
}

/** A one-time code for this sign-in. Only its hash is stored; it works once, for a minute. */
export async function issueCode(grant: CodeGrant): Promise<string> {
  const code = randomBytes(32).toString("base64url");
  await db.insert(oidcCodes).values({
    codeHash: sha256Url(code),
    clientId: grant.client.id,
    userId: grant.userId,
    sessionId: grant.sessionId,
    redirectUri: grant.redirectUri,
    scope: grant.scope,
    nonce: grant.nonce ?? null,
    codeChallenge: grant.codeChallenge ?? null,
    authTime: grant.authTime,
    expiresAt: new Date(Date.now() + CODE_SECONDS * 1000),
  });
  return code;
}

/**
 * The code's grant, used up — or null: unknown, used, expired, another client's, another redirect address, or a PKCE
 * verifier that doesn't match. A code is spent by the first attempt, right or wrong.
 */
export async function redeemCode(
  code: string,
  client: OidcClient,
  redirectUri: string | undefined,
  codeVerifier: string | undefined,
): Promise<{
  userId: string;
  sessionId: string;
  scope: string;
  nonce: string | null;
  authTime: Date;
} | null> {
  const [row] = await db
    .update(oidcCodes)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(oidcCodes.codeHash, sha256Url(code)),
        isNull(oidcCodes.usedAt),
        gt(oidcCodes.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!row) return null;
  if (row.clientId !== client.id || row.redirectUri !== redirectUri) return null;
  if (row.codeChallenge !== null) {
    if (!codeVerifier || !sameSecret(sha256Url(codeVerifier), row.codeChallenge)) return null;
  }
  return {
    userId: row.userId,
    sessionId: row.sessionId,
    scope: row.scope,
    nonce: row.nonce,
    authTime: row.authTime,
  };
}

/** A sign-in to an app: the tokens' `sid`. */
export interface SignIn {
  id: string;
  clientId: string;
  userId: string;
  scope: string;
  authTime: Date;
}

/**
 * The sign-in for a redeemed code, and its refresh token when the client gets one (only its hash is kept). Null when
 * the portal session ended in the meantime.
 */
export async function startSignIn(
  client: OidcClient,
  grant: { userId: string; sessionId: string; scope: string; authTime: Date },
): Promise<{ signIn: SignIn; refreshToken: string | undefined } | null> {
  if (!(await sessionLive(grant.sessionId, grant.userId))) return null;
  const refreshToken = client.refreshTokens ? randomBytes(32).toString("base64url") : undefined;
  try {
    const [row] = await db
      .insert(oidcSignIns)
      .values({
        clientId: client.id,
        userId: grant.userId,
        sessionId: grant.sessionId,
        scope: grant.scope,
        authTime: grant.authTime,
        refreshTokenHash: refreshToken ? sha256Url(refreshToken) : null,
        lastUsedAt: new Date(),
      })
      .returning();
    return row ? { signIn: row, refreshToken } : null;
  } catch (err) {
    // The session was deleted (signed out) between the check and the insert.
    if ((err as { cause?: { code?: string } }).cause?.code === "23503") return null;
    throw err;
  }
}

/** Is this portal session still there and unexpired, and this person's? */
async function sessionLive(sessionId: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: sessions.id, userId: sessions.userId, lastActiveAt: sessions.lastActiveAt })
    .from(sessions)
    .where(
      and(
        eq(sessions.id, sessionId),
        eq(sessions.userId, userId),
        gt(sessions.expiresAt, new Date()),
      ),
    );
  if (!row) return false;
  // Argo CD and Grafana asking is someone using them: it counts as use, and a session unused for 7 days ends here.
  return keepAlive(row);
}

/**
 * The person behind a sign-in that is still on: its portal session is there and unexpired, and the person is still
 * let in. `by` finds it by its id (`sid`, for userinfo) or by its refresh token; either way only for its own client.
 */
export async function liveSignIn(
  clientId: string,
  by: { sid: string } | { refreshToken: string },
): Promise<{ signIn: SignIn; person: Person } | null> {
  if ("sid" in by && !UUID.test(by.sid)) return null;
  const [row] = await db
    .select()
    .from(oidcSignIns)
    .where(
      and(
        eq(oidcSignIns.clientId, clientId),
        "sid" in by
          ? eq(oidcSignIns.id, by.sid)
          : eq(oidcSignIns.refreshTokenHash, sha256Url(by.refreshToken)),
      ),
    );
  if (!row || !(await sessionLive(row.sessionId, row.userId))) return null;
  const person = await admittedPerson(row.userId);
  if (!person) return null;
  await db.update(oidcSignIns).set({ lastUsedAt: new Date() }).where(eq(oidcSignIns.id, row.id));
  return { signIn: row, person };
}

/**
 * The own sign-out addresses of the apps signed in to from this portal session, but `except` (the app already
 * signing out). Read before the session is deleted: its sign-ins go with it.
 */
export async function appSignOuts(
  p: Provider,
  sessionId: string,
  except?: string,
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ clientId: oidcSignIns.clientId })
    .from(oidcSignIns)
    .where(eq(oidcSignIns.sessionId, sessionId));
  return rows
    .filter((r) => r.clientId !== except)
    .map((r) => p.clients.get(r.clientId)?.logoutUri)
    .filter((uri): uri is string => uri !== undefined)
    .sort();
}

/** The sign-in an ID token names (`sid`), if it is one of ours and belongs to this portal session. */
export async function signInOfSession(sid: string, sessionId: string): Promise<SignIn | null> {
  if (!UUID.test(sid)) return null;
  const [row] = await db
    .select()
    .from(oidcSignIns)
    .where(and(eq(oidcSignIns.id, sid), eq(oidcSignIns.sessionId, sessionId)));
  return row ?? null;
}

/** A person these apps let in, by id: active and a portal admin. */
export async function admittedPerson(userId: string) {
  const [person] = await db.select().from(users).where(eq(users.id, userId));
  return person && person.status === "active" && person.isAdmin ? person : null;
}

type Person = NonNullable<Awaited<ReturnType<typeof admittedPerson>>>;

/** What these apps learn about a person, in the ID token and from userinfo. */
export function claimsOf(person: Person) {
  return {
    sub: person.id,
    name: person.name,
    preferred_username: person.email,
    email: person.email,
    groups: [ADMIN_GROUP],
  };
}

const now = () => Math.floor(Date.now() / 1000);

export async function idToken(
  p: Provider,
  client: OidcClient,
  person: Person,
  signIn: SignIn,
  nonce?: string | null,
): Promise<string> {
  // A jti: Argo CD revokes an ID token by it when you sign out of Argo CD.
  return new SignJWT({
    ...claimsOf(person),
    auth_time: Math.floor(signIn.authTime.getTime() / 1000),
    sid: signIn.id,
    ...(nonce ? { nonce } : {}),
  })
    .setProtectedHeader({ alg: ALG, kid: p.publicJwk.kid, typ: "JWT" })
    .setIssuer(p.issuer)
    .setAudience(client.id)
    .setSubject(person.id)
    .setJti(randomBytes(16).toString("base64url"))
    .setIssuedAt()
    .setExpirationTime(now() + client.idTokenMinutes * 60)
    .sign(p.key);
}

export const accessTokenSeconds = (client: OidcClient) =>
  (client.accessTokenMinutes ?? client.idTokenMinutes) * 60;

export async function accessToken(p: Provider, client: OidcClient, signIn: SignIn) {
  return new SignJWT({ scope: signIn.scope, client_id: client.id, sid: signIn.id })
    .setProtectedHeader({ alg: ALG, kid: p.publicJwk.kid, typ: "at+jwt" })
    .setIssuer(p.issuer)
    .setAudience(`${p.issuer}/userinfo`)
    .setSubject(signIn.userId)
    .setJti(randomBytes(16).toString("base64url"))
    .setIssuedAt()
    .setExpirationTime(now() + accessTokenSeconds(client))
    .sign(p.key);
}

/**
 * The person behind an access token from this provider (never an ID token), and when the token ends — or null, also
 * when its sign-in is over: the portal session it came from has ended, or the person isn't let in any more.
 */
export async function personFromAccessToken(
  p: Provider,
  token: string,
): Promise<{ person: Person; exp: number } | null> {
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, p.publicKey, {
      issuer: p.issuer,
      audience: `${p.issuer}/userinfo`,
      typ: "at+jwt",
      algorithms: [ALG],
    }));
  } catch {
    return null;
  }
  const { sid, client_id: clientId, sub, exp } = payload;
  if (typeof sid !== "string" || typeof clientId !== "string" || typeof exp !== "number")
    return null;
  const live = await liveSignIn(clientId, { sid });
  if (!live || live.person.id !== sub) {
    log.info(
      { event: "oidc.sign_in_over", client: clientId, via: "userinfo" },
      "an app asked about a sign-in that has ended",
    );
    return null;
  }
  return { person: live.person, exp };
}

/**
 * An `id_token_hint` for the end-session endpoint: one of our ID tokens, for one of our clients. Its signature is
 * checked but not its expiry (OpenID Connect RP-Initiated Logout 1.0, section 2).
 */
export async function readIdTokenHint(
  p: Provider,
  hint: string,
): Promise<{ client: OidcClient; sid: string } | null> {
  try {
    const { payload, protectedHeader } = await compactVerify(hint, p.publicKey, {
      algorithms: [ALG],
    });
    if (protectedHeader.typ !== "JWT") return null;
    const claims = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown>;
    const client = typeof claims.aud === "string" ? p.clients.get(claims.aud) : undefined;
    if (claims.iss !== p.issuer || !client || typeof claims.sid !== "string") return null;
    return { client, sid: claims.sid };
  } catch {
    return null;
  }
}

/** The OpenID Provider metadata (OpenID Connect Discovery 1.0). */
export function discovery(p: Provider) {
  return {
    issuer: p.issuer,
    authorization_endpoint: `${p.issuer}/authorize`,
    token_endpoint: `${p.issuer}/token`,
    userinfo_endpoint: `${p.issuer}/userinfo`,
    end_session_endpoint: `${p.issuer}/end-session`,
    jwks_uri: `${p.issuer}/jwks`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: [ALG],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ["openid", "profile", "email", "groups"],
    claims_supported: [
      "sub",
      "name",
      "preferred_username",
      "email",
      "groups",
      "auth_time",
      "nonce",
      "sid",
    ],
    authorization_response_iss_parameter_supported: true,
  };
}
