# Moving the Apps

What changes in each app when it starts using the portal. Based on reading each app's code on 2026-12-10.

---

## Summary

| App | Choices in the portal | What the app's member table keeps |
|---|---|---|
| **homenews** | access, no access | no table needed |
| **homestorm** | access, no access | no table needed |
| **homework** | parent, child, no access | link to the student profile |
| **homeparentcontrol** | parent, no access | household, and who changed which rule |
| **homecal** | admin, member, no access | color, reminders, digest, holidays |

The order above is the order they move in ([ADR 0011](adr/0011-homenews-moves-first.md)).

## Steps for each app

1. Back up its database.
2. Add its people to the portal and set their access.
3. Link its existing users to portal people, keeping the app's row IDs.
4. Install `@homeportal/client` in its API and replace the session check with it. The app's own role rules stay
   ([ADR 0007](adr/0007-one-shared-portal-check.md)).
5. Remove its sign-in, register, invite and password pages, and its password and session data for people.
6. Send its web's 401 to the portal's sign-in, and show a "no access" page on 403
   ([access-design.md](access-design.md#what-apps-call)). Allow only its own web address in CORS, with credentials.
7. If it needs the family list (pickers, or cleaning up after people who lost access), make its secret in Admin →
   Apps, then put it in the app's cluster secret as `HOMEPORTAL_APP_SECRET`.
8. Test: a person with access, a person without, nobody signed in, each role, and device keys.

## Notes per app

### homenews

**Moved 2026-12-10** (homenews `f6162ee`). The API runs `portalAuth` on every route but `/health`, after CORS that
allows only `http://homenews.arch.internal`. The web app checks each page load in Next.js middleware (Node runtime)
with `createPortalClient().check()`, and its server passes the visitor's cookie on to the API. Data stays shared.
What was found before the move:

- No login today, so this adds a check instead of replacing one. Both the web app and the API need it.
- Stars, notes, read marks, highlights and settings are shared by everyone. Their tables already have an unused
  `user_id`, so they could become personal.
- Its pages are rendered on the web server, which calls the API inside the cluster. That server has to pass the portal
  cookie on, or every page gets a 401.
- Its API accepts calls from any website (CORS reflects the origin). With a cookie that must become its own web address
  only.
- Its scheduler runs inside the API process, not through a route, so the check doesn't touch it.

### homestorm

Moved 2026-12-11 (homestorm `1c1d8d8`, then `85c3858`). See homestorm's ADR 0022.

- One admin login. Only Better Auth's own tables point to `users`, so the whole user table can go.
- Meetings didn't belong to anyone: everyone with access saw and controlled all of them. Now each meeting has an owner
  (the portal person ID), the list shows only yours, and any other meeting is a 404 on every route.
- The existing meetings were given to the one person who had used homestorm by a one-off script, before a second
  migration made the owner required and dropped the Better Auth tables.
- A person's meetings are deleted 7 days after the portal stops listing them for homestorm (hourly, with the app
  secret). A paused person keeps theirs.
- Name, email and password left Settings → Profile, which now links to the portal's account page. Appearance stays.
- Argo CD applies an app's chart from its main branch before CI bumps the image, so a chart change the old image can't
  run with has to wait for a second deploy. homestorm kept `BETTER_AUTH_SECRET` in its chart for one deploy for this.

### homework

Moving from 2026-12-14 (homework `8bf0c29`, then a cleanup release). See homework's ADR 0018.

- **The rows stay.** The history's `created_by` and `actor_id` point at `users` rows, so `users` became the table of
  people (the portal ID added) rather than the history moving to portal IDs. A login from before links on its
  person's first visit when the email and the role both match.
- **Who each child is** is homework's: a parent picks, in Settings → Children, from the people the portal gives
  homework as an active child. That needs the family list, so homework has an app secret. A child nobody has linked
  sees "ask a parent" and reaches only `/api/me`. Losing access deletes nothing; deleting a profile unlinks.
- The child's name is the portal's now, not the student profile's.
- **`BETTER_AUTH_SECRET` was also a credentials key:** homework derives the key for its stored TeacherEase and SMTP
  passwords from it. It became `CREDENTIALS_SECRET` with the same value, and a copy is now kept off the cluster.
- Adding a child to the portal before the release, with the same email as their homework login, made the move need
  nothing from them but the new password.

### homeparentcontrol

Moving in two deploys from 2026-12-13 (homeparentcontrol `2846d85`, then a second). See its ADR 0016.

- **The password again** ([ADR 0013](adr/0013-password-again-for-an-app.md); removed 2026-12-15 by
  [ADR 0018](adr/0018-a-portal-session-is-enough.md)): the portal's part was built first. The
  app passes `confirmAfterIdleMinutes: 15`; its web sends `confirm_needed` to the portal's `/confirm`, and its menu has
  Lock. Signing in counts, so nobody is asked twice on the way in.
- **Who is a parent is the portal's answer.** The first parent on a fresh database creates the household; anyone else
  the portal lets in as a parent joins it on their first visit. That is also how a second parent is added now.
- The one parent from before was linked by email on their first visit: membership and six audit columns
  (`createdBy`, `grantedBy`, `revokedBy`, `publishedBy`, `acknowledgedBy`) moved to the portal ID. No app secret is
  needed: no names are shown and nothing is cleaned up when someone leaves.
- **The Macs' keys must not break:** a Mac that gets a 401 stops syncing until it restarts, and a rollback doesn't undo
  that. So deploy 1 leaves Better Auth checking them, with the app's own check beside it, counting agreement per key.
  Deploy 2 switches after a day with both Macs agreeing, then removes Better Auth.
- No route checked `owner`, `parent` or `admin`; children stay records with rules and Macs, with no access.
- Tried first on a restored copy of the live database, against the portal from its own tree. It had no backup at all;
  one was taken first.

### homecal

Moving from 2026-12-15 (homecal `e898e45`, then a cleanup release). See homecal's Phase 27 in its design plan.

- **Every member row stays**: deleting a homecal user deletes their events, assignments and routines. `personId` links
  a row to its portal person; `active` false hides someone the portal no longer lists or has paused (no reminders,
  digests or alerts), and they come back as they were.
- **Most members never open the calendar** but are on its events, so linking can't wait for a first visit: a family
  sync reads the family list (homecal's app secret) at boot and every five minutes, links by email, adds anyone new,
  and keeps names, emails and roles in step. A failed read changes nothing. Members who don't sign in are portal people
  with Calendar access and no password.
- **The machines keep their `hc_` keys** (the wall display, a speaker, other apps' service accounts), checked by homecal
  itself with homeparentcontrol's proven code, so Better Auth went entirely. Both devices retry on their own if
  refused, so there was no side-by-side day as for the Macs.
- The Family tab keeps colors and reminder delivery, with the portal's details read-only and a link to it. Service
  accounts and their keys stay homecal's.
- The iOS app isn't in use, so its token sign-in went with Better Auth (D8).
- **A page with data hooks must mount them after the session is known**: when the check waits out a portal outage,
  hooks that fired at mount have already failed, and nothing reruns them.
