# 0002: Build our own portal

- **Status:** accepted
- **Date:** 2026-12-10

## Context

We need one login for the family, a front page of apps that depends on the person, and roles the apps can use.
Ready-made identity products exist. We own all the home apps, and they all live under `arch.internal`.

## Decision

**Build our own**, as one app that holds both the login and the front page. Better Auth handles password hashing and
sessions. We never write those ourselves.

## Alternatives considered

- **authentik** (MIT core). Capable, but its shared-session mode (forward auth, domain level) can't restrict individual
  apps to different users ([docs](https://github.com/goauthentik/authentik/blob/main/website/docs/add-secure-apps/providers/proxy/forward_auth.mdx)),
  so each app would need its own session again. It's also heavier: about 715 MB idle in
  [one test](https://computingforgeeks.com/keycloak-vs-authentik-vs-zitadel-vs-authelia/), and its docs ask for 2 GB.
- **Pocket ID** (BSD-2-Clause). Small, but passkeys only, needs HTTPS from the start, and each app keeps its own session.
- **ForgeRock / Ping AM and IDM.** Far too heavy for a home, and offered only under a signed license agreement.
- **A links-only dashboard.** No login or roles, so it doesn't solve the problem.

## Consequences

- The portal does only what the family needs, and people, access and the front page are in one place.
- **Login security is our job:** keep Better Auth updated, and test the access check carefully.
- Argo CD and Grafana can't use our check. They start as links with their current logins. Single sign-on for them would
  need a standard OIDC provider in the portal, which is left for later.
