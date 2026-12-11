# 0008: Portal admin is its own setting, separate from Parent

- **Status:** accepted. The Parent role itself was removed later ([ADR 0012](0012-no-family-role.md)).
- **Date:** 2026-12-10

## Context

Someone has to add people, give access and register apps. Whoever can do that can open any app, by giving themselves
access.

## Decision

- **Portal admin is a setting on a person,** not part of the Parent role. It starts with one admin, and an admin can
  make others.
- **It opens no app by itself.** An admin needs access like everyone else.
- **There is always at least one active admin.** The portal refuses to pause or demote the last one.
- **The first person to open a new portal creates its admin.** After that, only admins add people; there is no sign-up.

## Alternatives considered

- **Every Parent is an admin.** Simpler, but a parent who only wants the calendar would also hold the keys to
  everything.

## Consequences

- Open the portal right after the first deploy, because first-run setup is open to anyone on the home network until then.
- If the only admin is locked out, the reset command (`kubectl exec`) is the way back in.
