# 0014 — The portal signs admins in to Argo CD and Grafana with OpenID Connect

- **Status:** accepted; signing out added by [0015](0015-signing-out-reaches-argo-cd-and-grafana.md); Argo CD no
  longer asks for the password again ([0018](0018-a-portal-session-is-enough.md))
- **Date:** 2026-12-15
- **Deciders:** the user

## Context

Argo CD and Grafana are links on the portal's front page that only an admin sees, each with its own login. They can't
use `@homeportal/client` (they aren't ours), but both sign in with OpenID Connect: Argo CD directly (`oidc.config`),
Grafana through its generic OAuth. The user asked for the portal to sign them in, on these terms: portal admins only;
both apps' own admin logins kept as the way in when the portal is down; Argo CD asks for the password again, as
homeparentcontrol does (ADR 0013); HTTPS (D3) later.

`@better-auth/oauth-provider` was the first idea. Read closely, it didn't fit: its post-login hook isn't told which
client is asking, so "the password again for Argo CD, not for Grafana" needs workarounds; it brings a consent page, a
signed-query flow that the portal's own sign-in page would have to drive, five or more tables, and a Better Auth upgrade.
All for two fixed apps.

## Decision

**A small provider in the portal API, at `/api/oidc`** (the API's ingress already routes `/api`), with only what the
two apps use:

- Discovery, JWKS, `authorize`, `token` (authorization code only, `client_secret_basic` or `client_secret_post`),
  `userinfo`. No refresh tokens (Grafana gets them since ADR 0015), no dynamic registration, no implicit flow.
- **Clients are configuration**: `OIDC_CLIENTS` (JSON, with their secrets) and the signing key `OIDC_SIGNING_KEY`
  (RSA, base64 of the PEM), both in the cluster Secret. Without them the provider is off and answers 404.
- **Redirect addresses match exactly**; an unknown client or address is an error page, never a redirect.
- **Codes** are 32 random bytes, kept only as a SHA-256, single use (a conditional update), one minute, bound to the
  client and address, and to the session and person (gone with either). PKCE S256 is checked when the client sends it;
  `plain` is refused.
- **ID tokens** (RS256, `kid` = the key's thumbprint) carry `sub` (the portal ID), `name`, `email`,
  `preferred_username`, `groups: ["portal-admin"]`, `nonce`, `auth_time`. Access tokens are JWTs too, typed `at+jwt`
  and meant for `userinfo` only; an ID token is refused there.
- **Who**: a portal admin, active. Anyone else goes back to the app with `access_denied`. A person paused or no longer
  an admin gets no tokens, and their access token stops working at `userinfo`.
- **Signed out**: the portal's sign-in, which comes back to the same `authorize` request (`returnTarget` knows these
  requests when the client and address are registered).
- **The password again** for a client with `confirmAfterIdleMinutes` (Argo CD, 15): the portal's `/confirm` page, the
  same rule and table as ADR 0013, kept under the client's app (`argocd`). Only an admin can confirm for it.
- **Lifetimes**: Argo CD keeps you signed in as long as its ID token lasts: 2 hours. Grafana's lasts an hour; Grafana
  then keeps its own session. (ADR 0015: both now end within a minute of signing out of the portal.)

Argo CD maps the `portal-admin` group to `role:admin`; Grafana maps it to `Admin` and refuses everyone else
(`role_attribute_strict`). Both keep their local admin login.

## Consequences

**Positive:** one sign-in for the admin tools; who may use them is the portal's admin setting; a password asked again
before the cluster's controls.

**Trade-offs:** hand-written protocol code, so it is narrow on purpose and covered by tests of every rule (mutations of
each fail a test), and was checked end to end against Grafana 11.1.5 and `openid-client` (strict ID token checks)
before Argo CD. Plain HTTP on the LAN: codes and tokens travel unencrypted like the portal's cookie (D3). No key
rotation yet: replacing `OIDC_SIGNING_KEY` signs everyone out of Argo CD. `prompt=login` and `max_age` aren't
supported (neither app sends them); `prompt=none` is.

## Notes

- `services/oidc.ts`, `routes/oidc.ts`, migration `0005_oidc_codes`. The apps' side is in arch-infra.
