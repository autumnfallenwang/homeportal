# 0006: Move one app at a time

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Five running apps need to switch to the portal. We own all of them, so nothing forces a long period where old and new
logins both work.

## Decision

- **One app at a time.** Each is finished and checked before the next one starts.
- **A one-time user migration per app:** link its users to portal people, then remove its login, passwords and sessions
  for people. The old and new logins never run side by side in the same app.
- **Back up the app's database first.**

## Alternatives considered

- **All apps at once.** Rejected: a mistake would lock the family out of everything.
- **Both logins for a while.** Rejected: more code to write and later remove, with no benefit when we control every app.

## Consequences

- Until the last app has moved, people use the portal for some apps and the old login for others.
- Device keys must keep working through each move.
- homecal has an iOS app that signs in by itself, so the two must move together.
