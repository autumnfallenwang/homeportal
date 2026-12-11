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

- The portal says "child"; homework must know which student. `users.child_id` stays in the member table, and a parent
  links each kid once.
- A database rule (`users_child_role_has_child`) ties the role to the link. The role leaves the table, so the API has to
  refuse a child who has no linked profile.
- A child's name follows the student profile today. It will come from the portal.
- The portal replaces the invite and reset links.

### homeparentcontrol

- `household_members` has owner and parent, and `users` has admin, but no route checks them. One parent role is enough.
- The portal also makes it possible to add a second parent, which the app can't do today.
- Children stay as records with rules and Macs. They have no access to the app.
- The Macs' keys belong to a service user. That user, the keys and their checks stay.
- It asks for the password again (ADR 0004).

### homecal

- The Family tab keeps color and reminder settings, with a link to the portal for everything else.
- Service accounts, speakers, the wall display and their `hc_` keys stay. They use the same Better Auth code as people do
  today, so that part can't simply be deleted.
- Deleting a user today also deletes the events they own. Removing access in the portal must not delete the user row.
- The iOS app has its own sign-in and keeps a token. It has to change at the same time.
