# 0019 — A session ends after 7 days unused, and 30 days after signing in at the latest

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** the user
- **Changes:** the session length in [0010](0010-two-calls-inside-the-cluster.md) (30 days, renewed when the portal is
  opened)

## Context

Until now a portal session lasted 30 days and was renewed whenever the portal itself was opened, so it could last
for ever. Apps couldn't renew it: only the portal can hand the browser a new cookie.

Since [ADR 0018](0018-a-portal-session-is-enough.md) no app asks for the password again, so the session is the only
gate. The user thought 30 days too long and asked what current apps do:
- **NIST SP 800-63B-4 (2025), password-only sign-in:** sign in again at least every 30 days; an idle limit is
  optional.
- **NIST, two-factor sign-in:** 24 hours, and 1 hour idle.
- **Workplace SSO such as Okta:** hours rather than days.
- **Consumer apps:** weeks on your own devices.

## Decision

**A session ends 7 days after it was last used, and 30 days after signing in whatever happens.**

- **30 days from signing in, never extended.** Better Auth's `expiresIn` stays 30 days, with `disableSessionRefresh`.
  The cookie's lifetime is the same 30 days, so the browser drops it too.
- **7 days unused ends it sooner.** `sessions.last_active_at` records use (migration 8), to the hour.
  - What counts as use: the portal's own pages, any home app's check, and Argo CD's and Grafana's calls (userinfo,
    refresh). A page left open that refreshes itself counts too.
  - Each of those reads goes through `keepAlive` (`services/session-life.ts`). An unused session is deleted there,
    which also ends its Argo CD and Grafana sign-ins (ADR 0015).
- **A daily pass** removes sessions that can't be used any more, alongside the sign-in log's.
- The idle clock of sessions that existed before this starts at the deploy.

## Consequences

- Everyone signs in at least once a month, which is within NIST's guidance for a password-only sign-in.
- A device left signed in and unused for a week is signed out, even if the person never signed out there.
- Someone who uses only the apps, never the portal's own pages, keeps their session: any app's use counts. Before,
  they had to sign in again every 30 days in any case; now they still do, at 30 days.
- A session in daily use still ends at 30 days, possibly mid-task. The app then sends the person to sign in, and
  after that back to where they were.
