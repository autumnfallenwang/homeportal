# Progress

A dated log of what was done and decided, newest first. The plan and milestone status live in [plan.md](plan.md).

---

## 2026-12-15

- **Cleanups after the moves** (M10, M11, M12). Each app's live database was backed up first.
  - **homework** (`7ea6066`): both people had linked on their first visits. Migration 0012 dropped Better Auth's
    tables, `invites` and the old login columns; the email link and `BETTER_AUTH_*` / `COOKIE_DOMAIN` went, and the
    key left the cluster secret. Live: every item kept, the stored passwords still open after a restart.
  - **homecal** (`222634d`): migration 0018 dropped `sessions`, `accounts`, `verifications` and the three users
    columns only Better Auth used; `apikeys` stays for the machines' keys. Live: every event kept, the four members
    linked, both machine keys in use.
  - **homeparentcontrol deploy 2** (`9d04baa`): the gate held, with about 2,000 agreements and no disagreement over
    30 hours. The awake Mac syncs on the app's own key check; its cleanup deploy waits for the second Mac.

- **A session ends after 7 days unused, and 30 days after signing in at the latest**
  ([ADR 0019](adr/0019-sessions-end-after-7-days-unused-or-30-days.md), D14). With no app asking for the password
  again, the user found 30 days, renewed for ever, too long.
  - **30-day maximum:** sessions are never renewed now (`disableSessionRefresh`).
  - **7-day idle limit:** `sessions.last_active_at` (migration 8) records use, to the hour. The portal's pages, every
    app's check, and Argo CD's and Grafana's calls count. An unused session is deleted at its next read, with its app
    sign-ins, and a daily pass removes the rest.
  - **Tests:** 5 new; 8 of 8 mutations caught.
  - **In a browser, locally:** the cookie lasts 30 days; 6 days unused stays signed in and counts as use; use doesn't
    extend it; 8 days unused sends you to sign in and removes the session.

- **A portal session is enough: no app asks for the password again** ([ADR 0018](adr/0018-a-portal-session-is-enough.md),
  superseding 0013). The user found Parent Control's password page read as a failed sign-in, and asked for every app
  to work alike: a live portal session opens it, otherwise the portal's sign-in, and signing out ends all; access is
  the portal admin's to set.
  - **homeparentcontrol** (`470a25b`, its ADR 0017) dropped `confirmAfterIdleMinutes` and Lock.
  - **Argo CD** lost `confirmAfterIdleMinutes` in `OIDC_CLIENTS`; the secret was patched without printing it.
  - **Tests:** the OIDC suite's Argo CD now matches live, with a test that an hour-old, "locked" session still gets a
    code; it fails if Argo CD's 15 minutes come back. The password-again feature stays covered by a client configured
    for it, and stays in the portal, unused.
  - **End to end, locally**, Parent Control against the portal with the password marked as needed again and the
    check's one-minute memory waited out: the old code sent the browser to the password page, the new one opened
    the app.

- **A sidebar like the other home apps** ([ADR 0017](adr/0017-a-sidebar-like-the-other-home-apps.md), M13, three
  deploys: `751cb3e`, `ab20c87`, `5725d62`). The user asked for the home apps' header and sidebar, with people and
  apps out in the sidebar. The portal now has homework's and Parent Control's layout, with homenews's title bar and
  folding groups:
  - **Layout:** the sidebar with Home, Your apps, Admin tools and Manage; groups fold and show a count; the sidebar
    folds to icons; both remembered per browser. On phones it's a menu.
  - **Settings:** Account and Appearance (light, dark or system; three text sizes). The user chose to keep Appearance
    for the portal only: the portal is the way in, with no say over the other apps.
  - **Admin pages:** each person and each app is a page, and each app shows who can open it.
  - **Sign-ins:** filters by person and failed only, kept in the address. The API takes `?person=` and `?failed=1`.
  - **Checks:** 53 API and 36 web tests; the new API filter fails its test under 6 of 6 mutations. Browser checks
    against a local production build with a test admin and a test child: 74 checks, covering desktop, phone, dark
    mode and large text, and that the theme is set before React loads. Live: each step rolled out, its pages served,
    the API refused callers not signed in, and logged no errors.

- **Signing out of Argo CD and Grafana at once** ([ADR 0016](adr/0016-signing-out-of-argo-cd-and-grafana-at-once.md),
  `876e4f1`). The user asked for instant rather than within a minute. Neither app takes OIDC front- or back-channel
  logout (nor does their latest code), so the portal calls each app's own sign-out address (`logoutUri`) from the
  browser. It does so when you sign out of the portal, and from a short page when signing out of one app signs the
  portal out; every home address is one site, so the browser sends the app its cookie. The one-minute check of ADR 0015
  stays for every other way a session ends. 20 tests in the OIDC suite and 3 for the web helper; 11 of 11 mutations
  caught. End to end against Argo CD 3.4.1 and Grafana 11.1.5, each at its own name on an unlisted domain like
  `.internal`: signing out of any of the three ended the others within 0.3 s. Live: the two addresses were added to
  `OIDC_CLIENTS` without printing it; no arch-infra change.

- **Signing out reaches Argo CD and Grafana, both ways** ([ADR 0015](adr/0015-signing-out-reaches-argo-cd-and-grafana.md),
  `07958d7`; arch-infra `db1740f`). Found by the user right after D12 went live: a portal sign-out left both apps
  signed in, and Grafana's own sign-out was undone by its auto-login. Neither app supports back- or front-channel
  logout, so each app sign-in is now tied to the portal session (`oidc_sign_ins`, migration 7). Argo CD asks
  `userinfo` at most a minute apart and Grafana renews one-minute access tokens with a refresh token; both are refused
  once the session has ended. Signing out of either app goes to the new end-session endpoint and signs out of the
  portal. 17 tests in the OIDC suite; 11 of 12 mutations fail them, and the one that survives is redundant with the
  signature check. End to end against Argo CD 3.4.1 (a throwaway minikube with arch-infra's `install.yaml`) and
  Grafana 11.1.5:
  - signing out of the portal ended Grafana in 32 s and Argo CD in 45 s;
  - signing out of Grafana signed out the portal, and Argo CD ended in 60 s;
  - signing out of Argo CD signed out the portal, and Grafana ended in 44 s.

  Live: the client settings were added to `OIDC_CLIENTS` without printing it; Argo CD's config was applied by hand and
  it restarted itself; Grafana synced and restarted.

- **Argo CD and Grafana sign in through the portal** (D12, [ADR 0014](adr/0014-openid-connect-for-argo-cd-and-grafana.md),
  `f5c4d01`; arch-infra `3fcebf6`). A small OpenID Connect provider at `/api/oidc`, for portal admins only; Argo CD asks
  for the password again after 15 minutes (the `/confirm` page of ADR 0013). `@better-auth/oauth-provider` was read
  first and set aside: its post-login hook isn't told which app is asking, and it would have needed a consent page,
  five tables and a Better Auth upgrade. Tests of every rule (11 new, mutations fail them). End to end before any live
  change: Grafana 11.1.5 against the portal from its tree (an admin straight in as Admin, a member refused, signed out
  → the portal's sign-in → back to the same Grafana page), and `openid-client` registered as Argo CD (strict ID token
  checks, userinfo, and the password-again round). Live: the signing key and both client secrets made and installed
  without printing; migration 6; Argo CD loaded the provider over plain HTTP and starts its flow at the portal; Grafana
  goes there by itself with PKCE. Both apps' local admin logins kept.

- **homecal's family in the portal** (by the portal's own code in its API pod, at the user's request): two members who
  never sign in were added with Calendar as member and no password, with the emails homecal had for them; another
  member was given Calendar as member; the admin's Calendar role became admin.
- **homecal's app secret** made the same way, straight into homecal's gitignored `cluster-secrets.env`. The first one
  was shown on screen by a wrong redirect, before it was installed anywhere; it was replaced at once, and only the
  second exists. Installed in `homecal-secrets`; the family list answered 200 from the homecal pod.
- **homecal backed up** first (`private/backups/` in its repo; it has no backup job).
- **homecal, deploy 1 (M12):** members through the portal (homecal Phase 27, `e898e45`). Its member rows stay, because
  deleting one deletes its events: `personId` links a row to its portal person and `active` hides someone the portal
  no longer lists (no reminders, nothing deleted). Most members never open the calendar, so a family sync reads the
  family list at boot and every five minutes and links by email. The wall display's and the speaker's `hc_` keys are
  checked by homecal itself with the code homeparentcontrol's tally proved, so Better Auth is gone; no device needed a
  new key. The iOS app isn't in use (D8). Tried first on a restored copy of the live database against the portal from
  its tree. Live: 18 migrations, the sync linked all four members at boot with the portal's roles, the speaker's syncs
  and the wall display's refresh both 200 through the new pod, signed out is the portal's 401, the open `/register`
  gone.

## 2026-12-14

- **homework backed up** before anything changed (`private/backups/` in its repo; it has no backup job).
- **homework, deploy 1 (M10):** everyone through the portal (homework's ADR 0018, `8bf0c29`). homework keeps its
  `users` rows as the table of people, with the portal ID added, so its history kept its row IDs; a login from before
  links on its person's first visit by email and role. A parent picks who each child is from the family list, with
  homework's app secret (made by the user, installed without printing; the family list answered 200 from inside the
  cluster). Its credentials key, which had been derived from `BETTER_AUTH_SECRET`, kept its value as
  `CREDENTIALS_SECRET`: the first boot opened both stored passwords. Tried first on a restored copy of the live
  database against the portal from its tree. Live: 12 migrations, Synced and Healthy, every route the portal's 401
  when signed out, CORS only homework's address. The old tables stay one release; a cleanup release drops them.

## 2026-12-13

- **The password again (D5, [ADR 0013](adr/0013-password-again-for-an-app.md)),** the portal's part of moving
  homeparentcontrol (M11), which goes before homework at the user's choice. An app passes `confirmAfterIdleMinutes` in
  its check; the portal keeps, per session and app, when it was last used (`confirmations`, migration 0004), answers
  `confirm_needed` after that long unused, and asks on its `/confirm` page. Signing in counts. Wrong passwords count
  toward the same limit as sign-in and are logged "again, for <app>". `lock()` ends it at once. Released as
  `client-v0.2.0`; apps that don't pass the option are answered as before. Tests: client 25, API 32 (5 new, which fail
  when the idle rule is removed).
- **homeparentcontrol backed up** before anything changed (`private/backups/` in its repo; it had no backup at all).
- **homeparentcontrol, deploy 1 (M11):** parents through the portal, with the password again after 15 minutes unused
  and a Lock button; the Macs' device keys unchanged (homeparentcontrol's ADR 0016, `2846d85`). Who is a parent is the
  portal's answer: the first creates the household, others join on their first visit, and the parent from before is
  linked by email on theirs. Its own key check runs beside Better Auth's and only counts agreement, per key.
- **Tried first on this machine** against a restored copy of its live database (the parent's email swapped for a test
  one) and the portal from `deploy/compose.yaml` built from this tree: the link by email moved the membership and 36
  audit rows; a second parent joined; someone without access saw "No access"; the password page after the idle time
  (shortened to a minute), a wrong password refused and logged "again, for Parental control"; Lock asked at once;
  "Not Alex? Sign out" went to sign-in; with the portal stopped the page waited while a device key still got 200; a
  grant was recorded under the portal ID.
- **Live:** the portal (`916a2d7`) and homeparentcontrol deployed, Synced and Healthy, migration 0006 applied. Signed
  out → 401 with the portal's sign-in; the old sign-up → 404; CORS only for its own web; `/sign-in` → `/`; Ivy's Mac
  mini syncing through the new pod with no key-check disagreement. Left: the user's first visit (which links them),
  then deploy 2 after a day of agreement from both Macs.

## 2026-12-11

- **homestorm moved (M9).** Decided with the user (D7 for homestorm): access only, no roles; each person sees only
  their own meetings, and a portal admin can't see anyone's; no sharing yet; a person's meetings are deleted 7 days
  after the portal stops listing them for homestorm (a paused person keeps theirs). Every `/api` route needs a portal
  session with homestorm access, and any meeting but your own is a 404. The first use of `family()`: homestorm asks it
  hourly, with its app secret, who still has access.
- **Tried first on this machine** with the portal from `deploy/compose.yaml` and three throwaway people, then deployed
  in two steps: the owner column, the 12 existing meetings given to the user, then the owner made required and
  homestorm's Better Auth tables dropped. Backed up first, with a copy kept off the cluster.
- **Learned:** Argo CD applies an app's chart from its main branch before CI bumps the image. A chart change the
  running image can't start with (homestorm's old image needed `BETTER_AUTH_SECRET`) has to wait for the next deploy.
  Noted in [app-migration.md](app-migration.md) for the next apps.
- **homestorm's app secret** made by the user and installed: in homestorm's gitignored `private/cluster-secrets.env` and
  the cluster's `homestorm-secrets`, never printed. Its hash matched the portal's, and the first sweep got a 200. Live
  checks inside the cluster: the key lists the one person with homestorm access (id, name, email, role, active); the
  key without "Bearer", with one character changed, a random key of the same shape, no key, and the key sent as a
  cookie all get 401 (`family.refused` logged); `/internal/family` is a 404 from the home network on both portal hosts.
  A new test: a secret lists only its own app, whichever app the caller claims to be. homestorm's old
  `BETTER_AUTH_SECRET` was removed from the file and the cluster.
- **The "Uses the portal's sign-in" switch removed (D11):** it only changed two labels, and every app is moving.
  Migration 0003 drops `apps.uses_portal`.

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
