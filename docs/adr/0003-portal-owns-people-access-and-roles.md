# 0003: The portal owns people, access and roles

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Four apps each have their own users, passwords and roles, so a person is added several times and has several passwords.

## Decision

- **The portal is the only place** for people, names, emails, passwords, app access and roles.
- **Apps hold no passwords, sessions or roles for people.** An app that needs per-person details keeps a small member
  table: its existing row ID, the portal's person ID, a copy of the name (and the email where it sends mail), and its own
  fields.
- **The portal decides who has a role; the app decides what that role can do**, and enforces it.
- **Device keys and the non-person accounts that own them stay in the apps.** Speakers, displays and Macs don't sign in
  through the portal.

What each app keeps is in [app-migration.md](../app-migration.md).

## Alternatives considered

- **Each app keeps its users, and the portal is an extra login on top.** Rejected: two places to manage every person.
- **No member tables at all.** Rejected: calendar events, reminders and history point to a person inside the app, and
  background jobs need names when nobody is signed in.

## Consequences

- Adding a person, changing a role and resetting a password happen once, in the portal.
- Keeping each app's row IDs keeps existing events, homework and history attached to the right person.
- Apps need the family list from the portal, so someone can be assigned an event before they first sign in.
- **Removing access must never delete data.** It only blocks the person.
