# Progress

A dated log of what was done and decided, newest first. The plan and milestone status live in [plan.md](plan.md).

---

## 2026-12-10

- **homenews moved (M8).** It had no login; now every page and API route but `/health` needs a portal session with
  News access, and its data stays shared (D7 for homenews). The client package was released as `client-v0.1.0`, with
  Hono made an optional peer so a Next.js app can install it. Tried first on this machine with the portal from
  `deploy/compose.yaml`: sign-in and back to the same page, server-built pages and browser calls with the cookie, a
  session ending while a page is open, a person without access, and the portal stopped (homenews answers 503 and shows
  a page that says so). On the cluster: the portal answers homenews's checks from inside the cluster, pages without a
  session go to sign-in, and a change from another site's page is refused.
- **No family role ([ADR 0012](adr/0012-no-family-role.md)):** a person is a portal admin or not, and has access and a
  role per app. Parent, Kid and the Defaults screen are gone: a new person opens nothing until an admin ticks each app,
  in the same form that adds them. Migration 0002 drops the column and the defaults table and keeps everyone's access;
  tried on a copy of the old schema with data first.
- **The portal is live (M6 done)** at http://homeportal.arch.internal. The admin was created right after the first sync,
  and setup is closed. On the cluster: Argo CD shows it synced and healthy, `/health` answers, `/internal` isn't
  reachable from the home network, the logs show only the setup and the sign-in, and the first backup wrote a 19 KB
  dump. It uses about 140 MB of memory in all. The pods restarted once with everything else when the machine rebooted.
- **The portal is built (M3–M5),** up to the point where homenews can move:
  - **API:** sign-in, password links, people, access, defaults, apps, the sign-in log, the check and the family list.
    Better Auth is 1.7.28, newer than the siblings' 1.4, and none of its own routes are exposed.
  - **`@homeportal/client`:** Hono middleware plus a plain client, with no dependencies. Packed as a `.tgz`, it installs
    and typechecks with homenews's minimum versions (Hono 4.11.9, Zod 4.3.6).
  - **Web:** sign-in, set password, front page, change password, and the admin screens.
  - **Tests:** 58, of which 26 run against a real Postgres. CI runs them all before it builds an image.
- **Password guessing is limited per email,** not per device: 10 wrong passwords in 15 minutes. Behind k3s' load
  balancer every device has the same address (`10.42.0.1`), so a limit per address would lock out the whole family.
- **Production images checked on this machine** with a stand-in app: first-run admin, a kid added from the defaults, the
  password link, opening the app without signing in again, coming back to the same page after sign-in, pausing, the
  portal being down (the app answers 503), the reset command, and a backup restored. About 135 MB in use in total.
- **Deploy started (M6):** the repo is public, which settles D9: apps install the client from a GitHub release. Both DNS
  names work, arch-infra has the Argo CD Application, and `ARCH_INFRA_TOKEN` (the token the other home apps use) is set.
  `homeportal-secrets` exists, with its values in the gitignored `private/cluster-secrets.env`.
- **Images stay private when the repo goes public.** They were first built while the repo was private and kept that, so
  the cluster couldn't pull them. Changing that takes GitHub's web page (there's no API for it), so CI now publishes
  them under new names, `homeportal/api` and `homeportal/web`, which are public from their first push. The old two are
  unused and can be deleted.
- **Decided:** portal admin is separate from Parent ([ADR 0008](adr/0008-portal-admin-separate-from-parent.md)),
  one-time password links ([ADR 0009](adr/0009-one-time-password-links.md)), two calls inside the cluster
  ([ADR 0010](adr/0010-two-calls-inside-the-cluster.md)), and homenews moves first
  ([ADR 0011](adr/0011-homenews-moves-first.md)). D5 and D8 wait for their apps, HTTPS (D3) for M7.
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
  ([ADR 0007](adr/0007-one-shared-portal-check.md)). How apps install it was settled later that day (D9).
- **Running apps checked** ([app-migration.md](app-migration.md)): all five can take access and roles from the portal.
  homework, homeparentcontrol and homecal need a small member table; homestorm and homenews don't.
- **Machine checked:** 34 of 62 GB of memory free with the desktop in normal use, no swap. Everything in k3s uses about
  4.7 GB.
