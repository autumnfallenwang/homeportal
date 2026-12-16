# 0004: One portal session, shared by every home app

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Today each app has its own session, but four of them use the same cookie name (`better-auth.session_token`) on
`.arch.internal`. The browser keeps only one, so signing in to one app replaces another's session.

## Decision

- **The portal's session is the only one.** Its cookie is set on `.arch.internal`, so it reaches every home app.
- **Each app asks the portal** who the person is and whether they can use that app, and may remember the answer for about
  a minute.
- **Not signed in or expired:** the app sends the person to the portal, which sends them back after sign-in.
- **The cookie has its own name,** so apps that haven't moved yet can't overwrite it.
- **homeparentcontrol asks for the password again,** because a parent may stay signed in on a shared computer.
  (Removed by [ADR 0018](0018-a-portal-session-is-enough.md): a portal session is enough for every app.)

The flow is in [access-design.md](../access-design.md).

## Alternatives considered

- **A session in each app, signed in through OIDC.** The usual choice when apps have different owners or domains. Here it
  would keep session tables in every app and make sign-out and role changes slower to take effect.

## Consequences

- Sign in once, and every app opens. Sign-out, role and access changes reach all apps within about a minute.
- **Every app receives the same cookie,** so a security hole in one could affect the others. This makes HTTPS and the
  rules in access-design.md matter more.
- If the portal is down, nobody can open the apps. Accepted: they all run on the same machine. Mac rules and reminders
  must not depend on the portal's session.
- Only apps under `arch.internal` can use this. The homecal iOS app needs a token from the portal instead.
