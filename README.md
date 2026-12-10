# homeportal

One entrance for the home apps. Each family member signs in once, sees the apps they may use, and opens them without
signing in again.

It replaces the separate logins in homecal, homework, homeparentcontrol and homestorm, and gives homenews a login check
it doesn't have today.

**Status:** approach agreed, no code yet. See [the plan](docs/plan.md) and [progress](docs/progress.md).

## How it works, in short

- **The portal owns people, access and roles.** You add a person once and choose which apps they can open, and as what
  role.
- **One session for every app.** An app asks the portal "who is this, and can they use me?" If nobody is signed in, the
  app sends them to the portal, and the portal sends them back.
- **Apps enforce the role and keep their own data.** The portal says "this is a child"; homework decides what a child
  can see, and keeps the link to the student profile.
- **No access is the default.** A new app stays closed until someone is given access.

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
