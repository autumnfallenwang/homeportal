# 0013: The password again, for an app that asks for it

- **Status:** superseded by [0018](0018-a-portal-session-is-enough.md): no app asks for the password again
- **Date:** 2026-12-13

## Context

One portal sign-in opens every app, and a portal session lasts 30 days ([ADR 0004](0004-one-portal-session.md)). A
parent who signs in on the family tablet to read News has, for a month, also opened homeparentcontrol there, where the
children's bedtime is set. While homeparentcontrol had its own sign-in, this couldn't happen. ADR 0004 said
homeparentcontrol would ask for the password again; D5 in the plan said when: once when opening it, then not again for
15 minutes of use. The apps hold no passwords, so the portal has to ask.

## Decision

- **The app asks for it, in its code:** `confirmAfterIdleMinutes: 15` in `@homeportal/client` (0.2.0). Each check then
  sends that number. It isn't a setting in Admin → Apps, so it can't be turned off there by mistake. Apps that don't
  send it are answered as before.
- **The portal keeps, per session and app, when it was last used** (`confirmations`). Every yes moves it on; the
  client remembers a yes for at most a minute, so "unused" is accurate to about a minute. Signing in counts as giving the
  password, so someone sent to sign in on the way to the app isn't asked twice.
- **Not given recently:** the check answers `confirm_needed`, the app's API answers 403 `{ error: "confirm_needed",
  confirmUrl }`, and its web goes to the portal's `/confirm?return=<page>`. The right password there sends the person
  back. It shows whose session this is, with a way to sign out.
- **Under the same limit as signing in:** wrong passwords count toward the 10 in 15 minutes, and every attempt is in
  the sign-in log, marked "again, for <app>". Better Auth checks the password against the session's own person
  (`verifyPassword`), with no new session.
- **Only for an app the person can open,** and only from the portal's own web page.
- **Lock:** the app can end it at once (`client.lock(cookie)`, which also forgets the remembered yes), so a parent
  handing the tablet back doesn't leave 15 minutes open. Signing out ends it too: the rows go with the session.

## Alternatives considered

- **Shorter sessions for everyone.** Would make every app ask for the password often, to protect one.
- **A setting per app in Admin → Apps.** One more thing to get right in a screen, for a rule that belongs to the app.
- **A fixed time from the last password, whatever the use.** Would interrupt a parent in the middle of setting rules.

## Consequences

- homeparentcontrol keeps what its own sign-in gave it: a signed-in portal on a shared device doesn't open it.
- Anyone who has used the app in the last 15 minutes on that device can still use it. Lock is the answer to that.
- The check now writes to the database for apps that ask (one small update a minute per person using it).
