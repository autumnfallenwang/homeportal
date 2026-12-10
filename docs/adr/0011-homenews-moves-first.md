# 0011: homenews moves first, then from easy to hard

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Apps move one at a time ([0006](0006-move-one-app-at-a-time.md)). The first proposal started with homestorm.

## Decision

- **The portal is finished first. Then homenews, homestorm, homework, homeparentcontrol, homecal.**
- **Each move is planned when its turn comes,** for both the portal and the app. Decisions that only matter to a later
  app wait until then.

## Alternatives considered

- **homestorm first.** It also needs no member table, but it has a login and a user to remove. homenews has neither, so
  it tests the new check and nothing else.

## Consequences

- homenews is open to the whole home network today, so the first move also closes the biggest gap.
- homenews renders pages on its server, so the first move also has to pass the cookie from its web server to its API.
