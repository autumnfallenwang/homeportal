# Plan

What the first version of homeportal includes, the decisions still open, and the milestones to get there. Progress
against this plan is logged in [progress.md](progress.md).

**Updated:** 2026-12-13

---

## First version (v1)

### In

- **Sign-in:** email and password, sign-out, reset links, limits on password guessing, a log of sign-ins.
- **People:** add, edit, pause; portal admin or not.
- **Access:** which apps each person can open and as what role, set one by one ([ADR 0012](adr/0012-no-family-role.md)).
- **Front page:** the apps the signed-in person can open.
- **For the apps:** the access check and the family list.
- **Argo CD and Grafana:** links that only the admin sees. The portal signs admins in to both with OpenID Connect
  ([ADR 0014](adr/0014-openid-connect-for-argo-cd-and-grafana.md)); their own logins stay as the way in when the
  portal is down.
- **Operations:** a nightly database backup and a command to reset the admin's password.

### Out (later)

Passkeys, llmgw and mcpgw status cards (admin only, read inside the cluster).

homejobboard isn't included: it isn't running.

---

## Decisions

| # | Decision | Outcome or recommendation | Status |
|---|---|---|---|
| D1 | Who can manage people and access | A separate portal admin setting, starting with one admin | decided: [ADR 0008](adr/0008-portal-admin-separate-from-parent.md) |
| D2 | How people get their first portal password | A one-time link the admin gives them. Nothing is copied from the apps. | decided: [ADR 0009](adr/0009-one-time-password-links.md) |
| D3 | HTTPS on `arch.internal` | Needed before the family relies on the portal. Traefik can serve it; how to get certificates that every device trusts is the open part. Settle it before M7. | open |
| D4 | How apps call the portal | Two calls inside the cluster, with a secret per app for the family list | decided: [ADR 0010](adr/0010-two-calls-inside-the-cluster.md) |
| D5 | Asking for the password again in homeparentcontrol | Removed: a portal session is enough for every app; Lock is gone too. (Was: once when opening it, then not again for 15 minutes of use, with a Lock button.) | superseded 2026-12-15 (user): [ADR 0018](adr/0018-a-portal-session-is-enough.md) |
| D6 | Order of the apps | homenews, homestorm, homeparentcontrol, homework, homecal. homeparentcontrol went before homework at the user's choice (2026-12-13). | decided: [ADR 0011](adr/0011-homenews-moves-first.md) |
| D7 | Will others use homenews or homestorm? | homenews: its data stays shared, with access only (no roles); personal stars and notes can come later through its unused `user_id`. homestorm: access only (no roles); each person sees only their own meetings, a portal admin included; no sharing yet; a person's meetings are deleted 7 days after their access goes (homestorm's ADR 0022). | decided: homenews 2026-12-10, homestorm 2026-12-11 |
| D8 | How the homecal iOS app signs in | Not needed: the iOS app isn't in use, so homecal dropped its token sign-in with Better Auth. If it comes back, it signs in to the portal. | decided 2026-12-15 (user) |
| D9 | How apps install the shared check package | A versioned `.tgz` from a GitHub release (`client-v*`). The repo is public, so apps need no token. | decided 2026-12-10 |
| D10 | Parent and Kid in the portal | Removed: a person is a portal admin or not, with access and a role per app. No defaults. | decided: [ADR 0012](adr/0012-no-family-role.md) |
| D11 | Marking which apps have moved | Removed: the "Uses the portal's sign-in" switch only changed two labels (the front page's "Separate from this sign-in" and Admin → Apps' "Not moved yet"), and every app is moving. Migration 0003 drops the column. | decided 2026-12-11 |
| D12 | Argo CD and Grafana sign in through the portal | A small OpenID Connect provider in the portal, for portal admins only; Argo CD asked for the password again after 15 minutes until [ADR 0018](adr/0018-a-portal-session-is-enough.md); both keep their local admin; HTTPS later (D3). | decided 2026-12-15 (user): [ADR 0014](adr/0014-openid-connect-for-argo-cd-and-grafana.md); signing out reaches both, either way, within a minute: [ADR 0015](adr/0015-signing-out-reaches-argo-cd-and-grafana.md); at once from the browser: [ADR 0016](adr/0016-signing-out-of-argo-cd-and-grafana-at-once.md) |
| D13 | The portal's look | The home apps' sidebar and title bar; People, Apps and Sign-ins in the sidebar; Settings with Account and Appearance. Appearance is the portal's alone, per browser. | decided 2026-12-15 (user): [ADR 0017](adr/0017-a-sidebar-like-the-other-home-apps.md) |
| D14 | How long a portal session lasts | 7 days unused (the portal, any home app, Argo CD and Grafana count as use), and 30 days after signing in at most, never extended. Was: 30 days, renewed when the portal was opened. | decided 2026-12-15 (user): [ADR 0019](adr/0019-sessions-end-after-7-days-unused-or-30-days.md) |

When a decision is made, record it as an ADR in [adr/](adr/), update this table, and log it in
[progress.md](progress.md).

---

## Milestones

Status: ✅ done · 🔄 in progress · ⬜ not started

### M0: Needs and approach ✅

- [x] Login, roles and user tables checked in every running app
- [x] Options compared: our own, authentik, Pocket ID
- [x] Needs agreed: one login, access and role per app, one shared session

### M1: Repo and docs ✅

- [x] Repo with README, plan, progress, ADRs 0001–0007 and two design docs

### M2: Decisions the portal needs ✅

- [x] D1, D2, D4 and D6 decided and recorded. The others wait for the milestone that needs them.

### M3: Scaffold and data model ✅

- [x] pnpm + Turborepo monorepo: `apps/api`, `apps/web`, `packages/shared`
- [x] Schema and migrations: people, apps, access, defaults, sign-in log; the running apps registered
- [x] Better Auth with its own cookie name; first-run admin; reset command

### M4: Access check ✅

- [x] The check and the family list
- [x] `@homeportal/client`, the shared package every app installs ([ADR 0007](adr/0007-one-shared-portal-check.md))
- [x] Tests: no entry, paused person, expired session, unknown app, wrong app secret

### M5: Web app ✅

- [x] Sign-in, password link and "back to the app" flow
- [x] Front page
- [x] Admin screens: people, access, apps, defaults, sign-ins

### M6: Deploy ✅

- [x] Dockerfiles, Helm chart, CI, memory limits; production images checked locally
- [x] Nightly backup script, with a restore tried once (locally)
- [x] Repo public (D9), so Argo CD can read the chart
- [x] Both images public: published under new names (`homeportal/api`, `homeportal/web`), public from the first push
- [x] **By the user:** the names `homeportal` and `homeportal-api` in the router's DNS
- [x] CI green, both images on GHCR; namespace and `homeportal-secrets` created in the cluster
- [x] `arch-infra` entry, and `ARCH_INFRA_TOKEN` so CI bumps the image tags
- [x] First sync, a check on the cluster: health, sign-in, `/internal` not reachable from the home network, logs, a
  backup run
- [x] **By the user:** create the admin right after the first sync

### M7: Family set up ⬜

- [ ] HTTPS (D3)
- [ ] People, access and first passwords

### M8–M12: Move the apps 🔄

One milestone each, following [app-migration.md](app-migration.md):

- [x] M8: homenews, 2026-12-10: every page and API route but `/health` needs a portal session with News access.
- [x] M9: homestorm, 2026-12-11: sign-in through the portal, each person's own meetings, and the owner sweep with its
  app secret.
- [x] M10: homework: everyone through the portal, the history kept on homework's own rows, a parent picks who each
  child is ✅ (2026-12-14), then the cleanup release ✅ (2026-12-15, homework `7ea6066`)
- [ ] M11: homeparentcontrol (moved before M10), 🔄: the password again (D5) in the portal ✅ (removed again by D5's
  ADR 0018), parents through the portal with the Macs' keys unchanged ✅ (2026-12-13), then the Macs' keys checked by
  homeparentcontrol itself, after a day of agreement ✅ (2026-12-15, `9d04baa`), then a cleanup deploy once both Macs
  have synced on it
- [x] M12: homecal: members through the portal, the family synced from its list (homecal keeps every member row and
  event), the machines' `hc_` keys checked by homecal itself ✅ (2026-12-15), then the cleanup release ✅ (2026-12-15,
  homecal `222634d`). The iOS app is out of scope (D8).

### M13: Look like the other home apps ✅

[ADR 0017](adr/0017-a-sidebar-like-the-other-home-apps.md), one deploy per step:

- [x] The layout: the sidebar with groups that fold, the title bar, the phone menu, Settings with Account and Appearance (`751cb3e`, live 2026-12-15)
- [x] Admin pages: a page per person and per app, plain rows instead of cards (`ab20c87`, live 2026-12-15)
- [x] Finishing touches: Sign-ins filters, clearer empty pages (`5725d62`, live 2026-12-15)
