# Progress

A dated log of what was done and decided, newest first. The plan and milestone status live in [plan.md](plan.md).

---

## 2026-12-10

- **Repo created:** `autumnfallenwang/homeportal`, with README, plan, this log, ADRs 0001–0006 and two design docs. It
  follows homestorm's light setup: plain Markdown docs, no devkit scaffold, hooks or project skills.
- **Approach decided:** build our own small portal ([ADR 0002](adr/0002-build-our-own-portal.md)) on the house stack
  ([ADR 0001](adr/0001-house-stack.md)). authentik's shared-session mode can't limit apps per person, and it uses more
  memory.
- **Needs agreed:**
  - the portal owns people, access and roles; apps keep only their own details
    ([ADR 0003](adr/0003-portal-owns-people-access-and-roles.md));
  - one portal session for every app ([ADR 0004](adr/0004-one-portal-session.md));
  - access per app, closed by default, with defaults from Parent or Kid
    ([ADR 0005](adr/0005-access-per-app-closed-by-default.md));
  - one app at a time, with a one-time user migration ([ADR 0006](adr/0006-move-one-app-at-a-time.md)).
- **Shared check decided:** the code that asks the portal is one package that every app installs, not a copy in each app
  ([ADR 0007](adr/0007-one-shared-portal-check.md)). How apps install it is still open (D9).
- **Running apps checked** ([app-migration.md](app-migration.md)): all five can take access and roles from the portal.
  homework, homeparentcontrol and homecal need a small member table; homestorm and homenews don't.
- **Machine checked:** 34 of 62 GB of memory free with the desktop in normal use, no swap. Everything in k3s uses about
  4.7 GB.
