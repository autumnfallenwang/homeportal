# 0018 — A portal session is enough: no app asks for the password again

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** the user
- **Supersedes:** [0013](0013-password-again-for-an-app.md), and Argo CD's password again in
  [0014](0014-openid-connect-for-argo-cd-and-grafana.md)

## Context

Two apps asked for the password again after 15 minutes unused: homeparentcontrol ([ADR 0013](0013-password-again-for-an-app.md),
D5) and Argo CD ([ADR 0014](0014-openid-connect-for-argo-cd-and-grafana.md), D12). The reason was a 30-day session on a
shared device: a parent signed in on the family tablet would otherwise leave those two apps open to whoever held it.

Opening homeparentcontrol from the portal then showed the portal's password page, which the user took for a failed
sign-in. They asked for every app to work the same way:
- a live portal session opens the app;
- without one, the app sends you to the portal's sign-in;
- signing out of the portal signs out of every app.

Who may open what is the portal admin's to decide, in the portal; no app should keep its own timer.

## Decision

**No app asks for the password again.** A live portal session, and access set by a portal admin, is all an app checks.

- **homeparentcontrol** stops passing `confirmAfterIdleMinutes` and drops its Lock button (its ADR 0017).
- **Argo CD** loses `confirmAfterIdleMinutes` in `OIDC_CLIENTS`. It works like Grafana: a live session gets a code
  without asking.
- **The portal keeps the machinery, unused:** the `/confirm` page, `POST /api/confirm`, the `confirmations` table, the
  client's `confirmAfterIdleMinutes` and `lock()`. Removing them would mean a new release of `@homeportal/client` for
  nothing an app needs.

## Consequences

- One rule for every app, with no page that looks like a second sign-in.
- On a device where a parent or admin is signed in to the portal, whoever holds it can open Parent Control and Argo CD
  until that session ends. Signing out of the portal on a shared device is the way to close it, and it ends every app
  at once (ADRs 0015 and 0016).
- How long a session lasts matters more now. It is 30 days, renewed when the portal itself is opened
  ([ADR 0004](0004-one-portal-session.md)).
