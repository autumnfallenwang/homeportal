# homeportal

One entrance for the home apps. Each family member signs in once, sees the apps they may use, and opens them without
signing in again.

It replaces the separate logins in homecal, homework, homeparentcontrol and homestorm, and gives homenews a login check
it doesn't have today.

**Status:** the portal runs at http://homeportal.arch.internal, with its admin set up. homenews and homestorm have moved to it. See [the plan](docs/plan.md) and [progress](docs/progress.md).

## How it works, in short

- **The portal owns people, access and roles.** You add a person once and choose which apps they can open, and as what
  role.
- **One session for every app.** An app asks the portal "who is this, and can they use me?" If nobody is signed in, the
  app sends them to the portal, and the portal sends them back.
- **Apps enforce the role and keep their own data.** The portal says "this is a child"; homework decides what a child
  can see, and keeps the link to the student profile.
- **No access is the default.** A new app stays closed until someone is given access.

## Use it in an app

Install the released package (it has no dependencies; Hono is needed only for the middleware):

```sh
pnpm add https://github.com/autumnfallenwang/homeportal/releases/download/client-v0.2.0/homeportal-client-0.2.0.tgz
```

```ts
import { type PortalEnv, portalAuth, requireRole } from "@homeportal/client";

const app = new Hono<PortalEnv>();
app.use("*", cors({ origin: WEB_ORIGIN, credentials: true }));
app.use("*", portalAuth({ app: "homework", isPublic: (path) => path === "/health" }));
app.use("/child/*", requireRole("child"));
app.get("/hello", (c) => c.json({ hello: c.get("person").name }));
```

What it answers when someone can't come in is in [access-design.md](docs/access-design.md#what-apps-call).

A portal session is enough: no app asks for the password again ([ADR 0018](docs/adr/0018-a-portal-session-is-enough.md)).
The client's `confirmAfterIdleMinutes` and `lock()` remain from [ADR 0013](docs/adr/0013-password-again-for-an-app.md), unused.

A Next.js web app can call `createPortalClient({ app }).check(cookieHeader)` in its middleware, to send people to sign
in before a page renders. For local development, run the portal with `deploy/compose.yaml` and register the app at its
local address, such as `http://localhost:3000`: cookies don't depend on the port, so the portal's cookie reaches the
app's local API too.

## Develop

Needs Node 22+, pnpm and Docker.

```sh
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm dev          # Postgres on :5434, API on :3001, web on http://localhost:3000
```

- `pnpm test`: everything, with integration tests against `homeportal_test` (created automatically; never the dev
  database). `pnpm test:fast` skips those.
- `pnpm lint`, `pnpm typecheck`.
- `docker compose -f deploy/compose.yaml up --build`: the production images, on http://localhost:52100.
- `pnpm --filter @homeportal/client pack`: the package the apps install. A `client-v*` tag makes a GitHub release of it.

## Deploy

On the home k3s cluster like the sibling apps: GHCR images, the Helm chart in `deploy/chart`, and an Argo CD Application
in `arch-infra` (`apps/homeportal.yaml`; review copy in `deploy/arch-infra/`).

- **Web:** http://homeportal.arch.internal. **API:** http://homeportal-api.arch.internal. Each name is added to the
  router's DNS by hand.
- **CI** runs all tests, builds both images, then bumps their tags in arch-infra with the `ARCH_INFRA_TOKEN` repo secret.
  Without it, that job skips with a warning and tags are bumped by hand.
- **Secrets** (`homeportal-secrets`): fill in a copy of `deploy/cluster-secrets.env.example` at
  `private/cluster-secrets.env`, then
  `HOMEPORTAL_SECRET_ENV=private/cluster-secrets.env bash scripts/create-cluster-secret.sh`.
- **First run:** open the web app and create the admin at once. Until then, anyone on the home network could.
- **Locked out:**
  `kubectl -n homeportal exec deploy/homeportal-api -- node --import tsx src/scripts/reset-password.ts <email>` prints a
  password link.
- **Backups:** every night at 03:40 (New York), the newest 14 kept, on the same disk as the database.
  `scripts/backup.sh list | now | fetch <name> | restore <file>`.
- **Logs:** `{namespace="homeportal"} | json`. Sign-ins: `| event="sign_in"`. Changes by an admin:
  `| event=~"person.*|access.*|app.*|password_link.*"`.

## Docs

| Doc | What's in it |
|---|---|
| [docs/plan.md](docs/plan.md) | First-version scope, open decisions, milestones with status |
| [docs/progress.md](docs/progress.md) | Dated log of what was done and decided |
| [docs/adr/](docs/adr/) | Architecture decision records, one decision each |
| [docs/access-design.md](docs/access-design.md) | Sign-in, the check each app makes, what the portal stores, the security rules |
| [docs/app-migration.md](docs/app-migration.md) | What changes in each app, and the steps to move one |

When a decision is made: record it as an ADR, update the plan, and log it in progress. Notes about the live apps and the
household stay in a local, gitignored `private/` folder.

## Decisions so far

| ADR | Decision |
|---|---|
| [0001](docs/adr/0001-house-stack.md) | Use the same stack and deployment as homestorm, and keep it small |
| [0002](docs/adr/0002-build-our-own-portal.md) | Build our own portal instead of running authentik or Pocket ID |
| [0003](docs/adr/0003-portal-owns-people-access-and-roles.md) | The portal owns people, access and roles; apps keep only their own details |
| [0004](docs/adr/0004-one-portal-session.md) | One portal session, shared by every home app |
| [0005](docs/adr/0005-access-per-app-closed-by-default.md) | Access is set per app, closed by default, and checked in each app's API |
| [0006](docs/adr/0006-move-one-app-at-a-time.md) | Move one app at a time, with a one-time user migration |
| [0007](docs/adr/0007-one-shared-portal-check.md) | The portal check is one shared package that every app installs |
| [0008](docs/adr/0008-portal-admin-separate-from-parent.md) | Portal admin is its own setting, separate from Parent |
| [0009](docs/adr/0009-one-time-password-links.md) | Passwords are set from one-time links |
| [0010](docs/adr/0010-two-calls-inside-the-cluster.md) | Apps make two calls to the portal, inside the cluster |
| [0011](docs/adr/0011-homenews-moves-first.md) | homenews moves first, then from easy to hard |
| [0012](docs/adr/0012-no-family-role.md) | No family role: a portal admin setting, and access and a role per app |
| [0013](docs/adr/0013-password-again-for-an-app.md) | The password again, for an app that asks for it |
| [0014](docs/adr/0014-openid-connect-for-argo-cd-and-grafana.md) | The portal signs admins in to Argo CD and Grafana with OpenID Connect |
| [0015](docs/adr/0015-signing-out-reaches-argo-cd-and-grafana.md) | Signing out reaches Argo CD and Grafana |
| [0016](docs/adr/0016-signing-out-of-argo-cd-and-grafana-at-once.md) | Signing out of Argo CD and Grafana at once, from the browser |
| [0017](docs/adr/0017-a-sidebar-like-the-other-home-apps.md) | A sidebar like the other home apps |
| [0018](docs/adr/0018-a-portal-session-is-enough.md) | A portal session is enough: no app asks for the password again |
| [0019](docs/adr/0019-sessions-end-after-7-days-unused-or-30-days.md) | A session ends after 7 days unused, and 30 days after signing in at the latest |
