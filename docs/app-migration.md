# Moving the Apps

What changes in each app when it starts using the portal. Based on reading each app's code on 2026-12-10.

---

## Summary

| App | Choices in the portal | What the app's member table keeps |
|---|---|---|
| **homestorm** | access, no access | no table needed |
| **homenews** | access, no access | no table needed |
| **homework** | parent, child, no access | link to the student profile |
| **homeparentcontrol** | parent, no access | household, and who changed which rule |
| **homecal** | admin, member, no access | color, reminders, digest, holidays |

The order above is the proposed order, simplest first ([plan.md](plan.md), D6).

## Steps for each app

1. Back up its database.
2. Add its people to the portal and set their access.
3. Link its existing users to portal people, keeping the app's row IDs.
4. Install `@homeportal/client` in its API and replace the session check with it. The app's own role rules stay
   ([ADR 0007](adr/0007-one-shared-portal-check.md)).
5. Remove its sign-in, register, invite and password pages, and its password and session data for people.
6. Test: a person with access, a person without, nobody signed in, each role, and device keys.

## Notes per app

### homestorm

- One admin login. Only Better Auth's own tables point to `users`, so the whole user table can go.
- Meetings don't belong to anyone: everyone with access sees and controls all of them.
- Name, email and password leave Settings → Profile. Appearance stays.

### homenews

- No login today, so this adds a check instead of replacing one. Both the web app and the API need it.
- Stars, notes, read marks, highlights and settings are shared by everyone. Their tables already have an unused
  `user_id`, so they could become personal.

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
