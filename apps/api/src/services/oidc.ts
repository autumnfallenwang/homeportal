// The portal as a small OpenID Connect provider (ADR 0014), for the two apps that sign in with their own OIDC
// support instead of @homeportal/client: Argo CD and Grafana. Only what they use:
//
//   - the authorization code flow, for registered clients with a secret (PKCE S256 when the client sends it);
//   - ID tokens and access tokens signed RS256 with the portal's key, published at the JWKS endpoint;
//   - only a portal admin gets a code; an app can ask for the password again (the portal's /confirm page).
//
// The clients and the key come from the environment (OIDC_CLIENTS, OIDC_SIGNING_KEY, both in the cluster Secret).
// Without them the provider is off and its endpoints answer 404.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import {
  calculateJwkThumbprint,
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
import { oidcCodes, users } from "../db/schema.js";
import { log } from "../lib/logger.js";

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
});
export type OidcClient = z.infer<typeof OidcClient>;

/** Everyone who may sign in to these apps: today, a portal admin only. */
export const ADMIN_GROUP = "portal-admin";

const CODE_SECONDS = 60;
const ACCESS_TOKEN_SECONDS = 3600;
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
): Promise<{ userId: string; scope: string; nonce: string | null; authTime: Date } | null> {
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
  return { userId: row.userId, scope: row.scope, nonce: row.nonce, authTime: row.authTime };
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
  grant: { nonce: string | null; authTime: Date },
): Promise<string> {
  return new SignJWT({
    ...claimsOf(person),
    auth_time: Math.floor(grant.authTime.getTime() / 1000),
    ...(grant.nonce ? { nonce: grant.nonce } : {}),
  })
    .setProtectedHeader({ alg: ALG, kid: p.publicJwk.kid, typ: "JWT" })
    .setIssuer(p.issuer)
    .setAudience(client.id)
    .setSubject(person.id)
    .setIssuedAt()
    .setExpirationTime(now() + client.idTokenMinutes * 60)
    .sign(p.key);
}

export async function accessToken(p: Provider, client: OidcClient, person: Person, scope: string) {
  return new SignJWT({ scope, client_id: client.id })
    .setProtectedHeader({ alg: ALG, kid: p.publicJwk.kid, typ: "at+jwt" })
    .setIssuer(p.issuer)
    .setAudience(`${p.issuer}/userinfo`)
    .setSubject(person.id)
    .setJti(randomBytes(16).toString("base64url"))
    .setIssuedAt()
    .setExpirationTime(now() + ACCESS_TOKEN_SECONDS)
    .sign(p.key);
}

export const ACCESS_TOKEN_LIFETIME = ACCESS_TOKEN_SECONDS;

/** The person behind an access token from this provider (never an ID token), or null. */
export async function personFromAccessToken(p: Provider, token: string): Promise<Person | null> {
  try {
    const { payload } = await jwtVerify(token, p.publicKey, {
      issuer: p.issuer,
      audience: `${p.issuer}/userinfo`,
      typ: "at+jwt",
      algorithms: [ALG],
    });
    return payload.sub ? await admittedPerson(payload.sub) : null;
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
    jwks_uri: `${p.issuer}/jwks`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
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
    ],
    authorization_response_iss_parameter_supported: true,
  };
}
