# 0016 — Signing out of Argo CD and Grafana at once, from the browser

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** the user

## Context

With [ADR 0015](0015-signing-out-reaches-argo-cd-and-grafana.md), signing out of the portal ends the Argo CD and
Grafana sessions within a minute: each app checks back with the portal that often. The user asked whether it could be
instant, and whether OpenID Connect has single logout built in.

It does, in three specs:
- **RP-Initiated Logout:** an app sends you to the provider to sign out. The portal has had this since ADR 0015.
- **Front-Channel Logout:** the provider's page loads each app's logout address.
- **Back-Channel Logout:** the provider calls each app's server.

Neither Argo CD nor Grafana takes front- or back-channel logout. That holds for the versions running (3.4.1 and 11.1.5)
and for their latest code (3.6.6, 13.4.0), where the only mention is in Grafana's Keycloak test setup.

Both apps do have an ordinary sign-out address: Argo CD's `/auth/logout` and Grafana's `/logout`. Each ends the session
on the server: Argo CD revokes the ID token by its `jti`; Grafana revokes its session token. They need only the app's
cookie, and every home address is on one site, `arch.internal`. So a portal page can call those addresses and the
browser sends the cookies.

- `.internal` isn't on the public suffix list, so browsers treat `arch.internal` as the site.
- Homework and homecal already depend on this: their pages send the portal's cookie to their APIs at other
  `arch.internal` addresses.

## Decision

**When you sign out in a browser, the portal calls each app's own sign-out address from that browser.**

- Each OIDC client can have a `logoutUri`, the app's sign-out address (`OIDC_CLIENTS`).
- **Signing out of the portal:** its answer names the `logoutUri` of each app signed in to from that session (its
  `oidc_sign_ins`). The page calls them (`fetch`, `no-cors`, with credentials), waits for them or three seconds, and
  then reloads.
- **Signing out of an app:** when the end-session endpoint signs the portal out, it returns a short "Signing out…" page
  that does the same for the other apps signed in from that session, then goes on to the app's registered address.
  - The addresses come from configuration, never from the request.
  - The page allows only its own script (a nonce), and requests only to those apps.
  - With no other app to sign out of, it redirects as before.
- **The one-minute check of ADR 0015 stays** for every other way a session ends: it runs out, the person is paused or
  no longer an admin, a sign-out on another device, or an app that didn't answer in time.

## Alternatives considered

- **Back- or front-channel logout as specified:** the apps don't support either.
- **A gate in front of both apps** (Traefik asking the portal on every request): instant in every case, but both apps
  would be unreachable at their addresses while the portal is down, and Argo CD's CLI and API tokens would need
  exceptions.
- **A shorter check** (say 15 seconds): only a settings change, but still not instant.

## Consequences

**Positive:** signing out in a browser ends both apps' sessions in that browser at once, whichever of the three you sign
out of.

**Trade-offs:**
- It relies on the browser sending the app cookies on a call from the portal's page: same site, `SameSite=Lax`.
  Checked in Chromium; another browser that withholds them falls back to the minute.
- Each sign-out makes a few extra requests. The apps' sign-out addresses redirect onwards, and the browser follows.

## Notes

- `services/oidc.ts` (`appSignOuts`), `routes/account.ts` (`/sign-out`), `routes/oidc.ts` (the signing-out page),
  `apps/web/src/lib/sign-out.ts`.
- Checked end to end before the live change, against Argo CD 3.4.1 (a throwaway minikube with arch-infra's
  `install.yaml`) and Grafana 11.1.5. Each ran at its own name under `e2e.localhost`, an unlisted ending like
  `.internal`, with the portal's cookie on that domain as on `arch.internal`:

  | Signed out of | The other apps ended |
  |---|---|
  | the portal (its menu) | Grafana and Argo CD within 0.3 s |
  | Grafana | the portal and Argo CD within 0.2 s |
  | Argo CD | the portal and Grafana within 0.2 s |
