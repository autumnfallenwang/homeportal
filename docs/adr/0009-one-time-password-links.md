# 0009: Passwords are set from one-time links

- **Status:** accepted
- **Date:** 2026-12-10

## Context

People need a first portal password, and a new one when they forget it. The portal sends no email. Four apps hold old
password hashes, for overlapping sets of people.

## Decision

- **A portal admin makes a link and hands it over.** The person opens it and chooses a password. The same link works for
  a first password and a forgotten one.
- **A link works once and for 72 hours.** Making a new one ends the earlier one. Using it signs the person out
  everywhere else.
- **Better Auth checks the link and stores the password.** The database keeps only a hash of the link's token.
- **Nothing is copied from the apps.**

## Alternatives considered

- **Copy the password hashes.** People have different passwords in different apps, so which one wins would be a guess.
- **The admin chooses a first password.** Then the admin knows it, and people tend to keep it.
- **Reset by email.** Needs a mail service, and kids may not have an inbox.

## Consequences

- Nobody but the person ever knows their password.
- Whoever opens the link first can set the password, so it has to reach the right person.
- A forgotten password needs an admin.
