# 0001: Same stack and deployment as homestorm, kept small

- **Status:** accepted
- **Date:** 2026-12-10

## Context

homeportal joins the home apps on the k3s cluster. homestorm is the newest of them and has the lightest setup. The
cluster runs on a desktop that is also used for daily work, media and games, so a new service should use little memory.

## Decision

- **Language and repo:** TypeScript; pnpm with a Turborepo monorepo (`apps/api`, `apps/web`, `packages/shared`).
- **API:** Hono + Zod. **Web:** Next.js App Router, React, Tailwind, shadcn components.
- **Database:** PostgreSQL with Drizzle, in its own `postgres:17-alpine` StatefulSet.
- **Login:** Better Auth for passwords and sessions.
- **Quality:** Vitest, Biome, `tsc --noEmit`. **Logs:** pino, one JSON line per event, collected into Loki.
- **Deploy:** images on GHCR, a Helm chart at `deploy/chart`, and GitOps through `arch-infra` and Argo CD.
- **Memory limits:** about 1 GB for the whole app. The sibling apps allow 2.5 GB each.

## Alternatives considered

- **One container for web and API, or a database shared with another app.** Rejected: it would save little (a sibling's
  database uses about 30-45 MB) and make homeportal different from the others.

## Consequences

- Patterns, deploy files and lessons from homestorm carry over directly.
- Expected use is about 200 MB. On 2026-12-10 homestorm used 204 MB and homework 215 MB, database included.
- This repo stays plain Markdown docs plus code: no devkit scaffold, hooks or project skills.
