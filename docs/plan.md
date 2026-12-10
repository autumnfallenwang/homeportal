# Plan

What the first version of homeportal includes, the decisions still open, and the milestones to get there. Progress
against this plan is logged in [progress.md](progress.md).

**Updated:** 2026-12-10

---

## First version (v1)

### In

- **Sign-in:** email and password, sign-out, reset links, limits on password guessing, a log of sign-ins.
- **People:** add, edit, pause; Parent or Kid.
- **Access:** which apps each person can open and as what role, filled in from the family role.
- **Front page:** the apps the signed-in person can open.
- **For the apps:** the access check and the family list.
- **Argo CD and Grafana:** links that only the admin sees, with their current logins.
- **Operations:** a nightly database backup and a command to reset the admin's password.

### Out (later)

Passkeys, single sign-on for Argo CD and Grafana, llmgw and mcpgw status cards (admin only, read inside the cluster).

homejobboard isn't included: it isn't running.

---

## Open decisions

| # | Decision | Recommendation | Status |
|---|---|---|---|
| D1 | Who can manage people and access | A separate portal admin setting, not part of Parent. Start with one admin. | open |
| D2 | How people get their first portal password | Everyone sets a new one from a one-time link the admin gives them. Nothing is copied from the apps. | open |
| D3 | HTTPS on `arch.internal` | Needed before the family relies on the portal. Traefik can serve it; how to get certificates that every device trusts is the open part. | open |
| D4 | How apps call the portal | The two calls in [access-design.md](access-design.md), with a secret per app for the family list and answers remembered for a minute. | open |
| D5 | Asking for the password again in homeparentcontrol | Once when opening it, then not again for 15 minutes of use. | open |
| D6 | Order of the apps | homestorm, homenews, homework, homeparentcontrol, homecal: simplest first, and homecal last because of its iOS app. | open |
| D7 | Will others use homenews or homestorm? | If others read homenews, make stars, notes and read marks personal when it moves. | open: the user's call |
| D8 | How the homecal iOS app signs in | It signs in to the portal and keeps a token, which homecal checks the same way as the cookie. Settle it before M12. | open |
| D9 | How apps install the shared check package | Simplest if homeportal is public, like the sibling repos. While it's private, every app's build needs a token to download the package. Settle it in M4. | open |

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

- [x] Repo with README, plan, progress, ADRs 0001–0006 and two design docs

### M2: Open decisions settled 🔄

- [ ] D1–D6 decided and recorded (D7 and D8 can wait for their app, D9 for M4)

### M3: Scaffold and data model ⬜

- [ ] pnpm + Turborepo monorepo: `apps/api`, `apps/web`, `packages/shared`
- [ ] Schema and first migration: people, apps, access, defaults, sign-in log
- [ ] Better Auth with its own cookie name; first-run admin; reset command

### M4: Access check ⬜

- [ ] The check and the family list
- [ ] `@homeportal/client`, the shared package every app installs ([ADR 0007](adr/0007-one-shared-portal-check.md))
- [ ] Tests: no entry, paused person, expired session, unknown app, wrong app secret

### M5: Web app ⬜

- [ ] Sign-in, reset link and "back to the app" flow
- [ ] Front page
- [ ] Admin screens: people, access, apps

### M6: Deploy ⬜

- [ ] Dockerfiles, Helm chart, CI, `arch-infra` entry, memory limits
- [ ] HTTPS (D3); nightly backup, with a restore tried once

### M7: Family set up ⬜

- [ ] People, access and first passwords; Argo CD and Grafana links

### M8–M12: Move the apps ⬜

One milestone each, following [app-migration.md](app-migration.md):

- [ ] M8: homestorm
- [ ] M9: homenews
- [ ] M10: homework
- [ ] M11: homeparentcontrol
- [ ] M12: homecal and its iOS app
