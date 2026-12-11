# 0005: Access is set per app and closed by default

- **Status:** accepted; the family role and its defaults were removed by [ADR 0012](0012-no-family-role.md)
- **Date:** 2026-12-10

## Context

With one shared session, being signed in is not enough: a person may use homework but not homenews.

## Decision

- **Access is one entry per person and app,** with a role if the app has roles. No entry means no access.
- **A family role (Parent or Kid) fills in the default apps and roles** when a person is added. Any of them can then be
  changed for that one person.
- **Every app checks access in its API,** not only on its web pages, because the API has its own address.
- **Signed in without access:** the app shows a "no access" page with a link to the portal, not a login page.
- **The front page lists only the apps the person can open.** This is for convenience, never the protection itself.

## Alternatives considered

- **Family role only, with no per-person changes.** Simpler, but one exception would need a new role.
- **Every app set by hand for every person.** Works, but it's repetitive, and easy to get wrong for a new app.

## Consequences

- A new app stays closed until people are given access.
- Each app needs a test that a signed-in person without access is refused.
