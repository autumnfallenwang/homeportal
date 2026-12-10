# 0007: One shared package for the portal check

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Every app has to ask the portal who a person is and whether they can use that app
([0005](0005-access-per-app-closed-by-default.md)). The sibling apps share code by copying it, and the copies drift:
the logging file has five different versions, and improvements made in newer apps never reached the older ones. For
access control, a fix that reaches only some apps leaves the others open.

## Decision

- **The check is written once,** as a small package in this repo (`packages/client`, imported as `@homeportal/client`).
  Every app installs it.
- **The package does what is the same everywhere:** ask the portal, remember the answer for about a minute, refuse when
  there's no access or the check fails, and say when the person has to sign in.
- **Each app keeps its own rules:** what each role can open, which routes are public, and its device keys.

Roughly, in homework's API:

```ts
import { portalAuth } from "@homeportal/client";

app.use("/api/*", portalAuth({ app: "homework" })); // shared: who is this, can they use homework?
app.use("/api/child/*", requireRole("child"));      // homework's own rule
```

## Alternatives considered

- **Paste the code into each app,** as with logging. Rejected: every fix would have to be repeated five times.

## Consequences

- The check is fixed and tested in one place. Each app picks up a fix by changing a version number and redeploying, so a
  security fix isn't finished until every app has it.
- The package has to stay small. The apps use different versions of Hono and Zod, so it can't force one on them.
- Apps need a way to install it, also in their CI builds (D9 in [plan.md](../plan.md)).
