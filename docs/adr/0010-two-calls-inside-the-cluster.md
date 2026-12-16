# 0010: Apps make two calls to the portal, inside the cluster

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Apps need to know who is asking ([0004](0004-one-portal-session.md), [0005](0005-access-per-app-closed-by-default.md)),
and some need their people's names when nobody is signed in ([0003](0003-portal-owns-people-access-and-roles.md)).

## Decision

- **Check:** the app passes on the person's portal cookie and its own key. It gets back the person and role, "signed
  out" or "no access". It needs no secret: the cookie is the proof.
- **Family list:** the app sends its own secret and gets everyone with access to it, paused people included. An admin
  makes the secret in the portal, which keeps only its hash.
- **Both stay inside the cluster.** The portal's Ingress routes `/api` and `/health`, not `/internal`.
- **A yes is remembered for at most a minute; a no never.** New access works at once, and removed access ends within a
  minute.
- **Apps only read the session.** It lasts 30 days and is renewed when the portal itself is opened, because only the
  portal can hand the browser a renewed cookie. (Changed by [ADR 0019](0019-sessions-end-after-7-days-unused-or-30-days.md):
  never renewed; it ends 30 days after signing in, or after 7 days unused, and any app's use counts.)

## Alternatives considered

- **Signed tokens that apps check themselves.** No call to the portal, but pausing someone or removing access would wait
  until the token expires.
- **A secret for the check too.** One more secret per app, protecting an answer that the cookie's owner can see anyway.

## Consequences

- An app without a member table, like homenews, needs no secret at all.
- When the portal doesn't answer, apps refuse with "portal unavailable" instead of sending people to sign in.
- Someone who never opens the portal itself signs in again every 30 days.
- homeparentcontrol's second password check needs a third call. It's designed when that app moves (D5).
