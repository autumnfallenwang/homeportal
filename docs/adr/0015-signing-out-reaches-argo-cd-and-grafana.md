# 0015 — Signing out reaches Argo CD and Grafana

- **Status:** accepted; made instant in the browser by [0016](0016-signing-out-of-argo-cd-and-grafana-at-once.md)
- **Date:** 2026-12-15
- **Deciders:** the user

## Context

After [ADR 0014](0014-openid-connect-for-argo-cd-and-grafana.md), signing in worked but signing out didn't carry over.
The user found it the same day:

- Signing out of the portal left Argo CD signed in, for up to 2 hours (its ID token), and Grafana too, for days (its
  own session).
- Signing out of Grafana was undone at once: its auto-login went back to the portal, which was still signed in.
- Signing out of Argo CD ended Argo CD only.

Neither Argo CD 3.4.1 nor Grafana 11.1.5 supports OpenID Connect back-channel or front-channel logout, so the portal
can't tell them. But each asks the portal again, in its own way (read in their source at those versions):

- **Argo CD** calls `userinfo` on its requests when `enableUserInfoGroups` is on. It keeps the answer for
  `userInfoCacheExpiration`, and a 401 ends its session.
- **Grafana** renews its access token with the refresh token when it runs out (`use_refresh_token`). A refused renewal
  ends its session.

## Decision

**Each sign-in to an app belongs to the portal session it came from.**

- A row in `oidc_sign_ins` is made when the code is turned into tokens. It is deleted with the portal session, and its
  id is the tokens' `sid`.
- `userinfo` and the refresh token work only while that sign-in is on:
  - the session is there and unexpired;
  - the person is still an active portal admin;
  - the token is that app's own.
- **Argo CD:** the access token lasts as long as its ID token (2 hours). It calls `userinfo` with
  `userInfoCacheExpiration: 1m`.
  - `userinfo` sends `exp`, the access token's. Without it, Argo CD keeps the answer for as long as its ID token lasts,
    which would hide a sign-out for hours.
- **Grafana:** a one-minute access token (`accessTokenMinutes: 1`) and a refresh token (`refreshTokens: true`).
  - The refresh token is random and kept as a SHA-256. It is bound to the client's secret and good until the portal
    session ends, so it isn't rotated.
  - A refresh gives a new access token and ID token, with the same `sid` and `auth_time` and no `nonce`.
- **So signing out of the portal ends both within about a minute.** So does the session running out, or the person
  being paused or no longer an admin.

**Signing out of an app signs you out of the portal**, through `end_session_endpoint` (OpenID Connect RP-Initiated
Logout 1.0).

- Argo CD's `logoutURL` and Grafana's `signout_redirect_url` lead to it.
- It signs the portal out only when the `id_token_hint` names a sign-in from this browser's own portal session. The
  hint's signature is checked, not its expiry.
- It then returns to an address in the app's `postLogoutRedirectUris`. An unregistered address is an error page.
- Without that proof nothing is signed out, and the browser lands on the portal's front page.
- With the portal signed out, the other app ends within a minute. So signing out of either app is signing out of the
  home apps as a whole.

ID tokens now carry a `jti`: Argo CD revokes an ID token by its `jti` when you sign out of Argo CD.

## Alternatives considered

- **Back-channel logout** (the portal calls each app): neither app supports it.
- **Front-channel logout** (the portal's sign-out page loads each app's logout in hidden frames): it only covers a
  sign-out in that same browser. Not a session running out, someone paused, or admin taken away. It also depends on
  cookies in frames.
- **Shorter ID tokens for Argo CD:** Argo CD would show its login button again every few minutes.
- **Signing out of an app ends only that app:** Grafana's auto-login signs straight back in, so its sign-out would still
  do nothing visible.

## Consequences

**Positive:**
- One sign-out, everywhere, within a minute.
- Pausing someone or taking away admin ends their Argo CD and Grafana sessions too.

**Trade-offs:**
- A delay of up to a minute: the two apps' caches.
- Argo CD and Grafana now ask the portal every minute. With the portal down for longer, they sign you out; their local
  admin logins still work.
- Argo CD keeps one access token per person, not per browser. Signing in to Argo CD in a second browser replaces the
  one used for the first.
- A Grafana session from before this change has no refresh token, so it doesn't see a portal sign-out until it is
  signed out once.

## Notes

- `services/oidc.ts`, `routes/oidc.ts`, migration `0006_oidc_sign_ins`. The apps' side is in arch-infra.
- Checked end to end before the live change, against Argo CD 3.4.1 (a throwaway minikube with arch-infra's
  `install.yaml`) and Grafana 11.1.5:

  | Signed out of | The portal | Grafana | Argo CD |
  |---|---|---|---|
  | the portal | signed out | ended after 32 s | ended after 45 s |
  | Grafana | signed out | ended at once | ended after 60 s |
  | Argo CD | signed out | ended after 44 s | ended at once |
