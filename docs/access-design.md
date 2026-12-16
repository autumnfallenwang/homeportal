# Sign-in and Access Design

How a person signs in, how an app knows who they are, and what the portal stores. The decisions behind this are ADRs
[0003](adr/0003-portal-owns-people-access-and-roles.md), [0004](adr/0004-one-portal-session.md),
[0005](adr/0005-access-per-app-closed-by-default.md), [0007](adr/0007-one-shared-portal-check.md) to
[0010](adr/0010-two-calls-inside-the-cluster.md), and [0013](adr/0013-password-again-for-an-app.md).

---

## Opening an app

```
Open homework.arch.internal
  → homework asks the portal: "who is this, and can they use homework?"
      signed in, has access  → person and role → homework opens
      signed in, no access   → "no access" page with a link to the portal
      not signed in, expired → portal sign-in → back to homework
      password not given recently, for an app that asks for it again
                             → the portal's password page → back to the app
```

Clicking an app on the portal's front page is the same: the app makes the same check.

## Who does what

| | Portal | App |
|---|---|---|
| Who is this person? | decides | asks |
| Can they open this app, and as what role? | decides | asks, then enforces |
| What can that role see and do? | doesn't know | decides and enforces |
| App data: events, homework, rules, colors | doesn't store | stores |

## Who can do what in the portal

A person has two portal settings, and one line per app ([ADR 0012](adr/0012-no-family-role.md)). All of them are set by
a portal admin.

| Level | Setting | Values |
|---|---|---|
| Portal | Admin | yes or no. Manages people, access and apps; opens no app by itself. There's always one active admin. |
| Portal | Status | active or paused. Paused: signed out everywhere, can't sign in, every app says no. |
| Each app | Access | yes or no. No line means no. |
| Each app | Role | one of the roles the app offers; none for an app without roles |

## Example: adding a kid

1. A portal admin adds the person, ticks their apps and picks a role for each. Nothing is open until it's ticked:

   | App | Access | Role |
   |---|---|---|
   | homecal | yes | member |
   | homework | yes | child |
   | homenews | no | - |

2. homecal gets the person from the family list, so events can be assigned to them straight away.
3. In homework, a parent links them once to their student profile.
4. The person signs in to the portal and sees homecal and homework.

## What the portal stores

| Table | One row per | Key fields |
|---|---|---|
| `users`, `sessions`, `accounts`, `verifications` | Better Auth | name, email, password hash; active or paused, portal admin; when each session was last used ([ADR 0019](adr/0019-sessions-end-after-7-days-unused-or-30-days.md)) |
| `apps` | registered app | key (`homework`), name, URL, icon, the roles it offers, a hash of its secret |
| `access` | person and app | role, if the app has roles |
| `sign_in_log` | password given to the portal | person, email as typed, time, result, browser, and the app if it was asked again for one; kept 180 days |
| `confirmations` | session and app | when the password was last given for that app, or the app last used; empty after Lock. Goes with the session. |
| `oidc_sign_ins` | sign-in to Argo CD or Grafana | the app, person and portal session, a hash of Grafana's refresh token. Goes with the session, which ends the app's sign-in. |

Argo CD and Grafana are also rows in `apps`, but the portal only shows their links. They sign in to the portal with
OpenID Connect, for portal admins only ([ADR 0014](adr/0014-openid-connect-for-argo-cd-and-grafana.md)). Signing out of
the portal ends them within a minute, and signing out of either signs out of the portal ([ADR 0015](adr/0015-signing-out-reaches-argo-cd-and-grafana.md)).
In the browser it is at once: the portal calls their own sign-out addresses from it ([ADR 0016](adr/0016-signing-out-of-argo-cd-and-grafana-at-once.md)).

## What apps call

Both calls go from the app's API to the portal's API, inside the cluster (`/internal`, which the Ingress doesn't route). Apps don't write the check themselves: they
install the shared package ([ADR 0007](adr/0007-one-shared-portal-check.md)).

| Call | Sends | Gets back |
|---|---|---|
| **Check** | the person's portal cookie, and the app's key | person ID, name, email and role; or "not signed in"; or "no access" |
| **Family list** | the app's own secret, since background jobs have no signed-in person | the people with access to that app |
| **Lock** | the person's portal cookie, and the app's key | nothing: the app's next check asks for the password again |

No app asks for the password again now ([ADR 0018](adr/0018-a-portal-session-is-enough.md)); Lock and `confirm_needed`
remain, unused. An app that asked for it ([ADR 0013](adr/0013-password-again-for-an-app.md)) sent, with each check, how
many minutes it may go unused. The portal answers "password needed" when the password wasn't given, or the app used,
within that time. Signing in counts as giving it.

What an app's API answers when the check says no:

| Answer | When | What the app's web does |
|---|---|---|
| 401 `signed_out`, with `signInUrl` | no session, or it expired | go to `signInUrl?return=<this page's address>` |
| 403 `no_access`, with `portalUrl` | signed in, no access to this app | show "no access" with a link to the portal |
| 403 `confirm_needed`, with `confirmUrl` | only for an app that asks for the password again | go to `confirmUrl?return=<this page's address>` |
| 403 `wrong_origin` | a change sent from another site's page | nothing: its own pages never get this |
| 503 `portal_unavailable` | the portal didn't answer | say so and try again, without going to sign-in |

## Security rules

- **Closed by default.** If there's no access entry, or the check fails for any reason, the answer is no.
- **The check runs in the app's API,** on every route that isn't public.
- **The portal only sends people back to registered app URLs,** so a link can't send them to another site after sign-in.
- **The cookie** can't be read by scripts (`HttpOnly`), has its own name, and is sent only over HTTPS once we have it.
- **Apps accept changes only from their own web address.** The shared cookie is sent with requests from any
  `arch.internal` page, so the cookie alone doesn't prove where a request came from.
- **The portal's own API takes changes only from the portal's web address,** and its pages can't be shown in a frame.
- **Password guessing is limited:** after 10 wrong passwords for one email within 15 minutes, sign-in for that email
  waits. A password asked again for an app counts toward the same limit, and is logged like a sign-in. Someone could use this to keep another person from signing in for a while; a password link gets past it.
- **Password links work once and expire** after 72 hours. The token is after the `#`, so it never reaches a server log.
- **A reset command,** run with `kubectl exec`, prints a password link. It's the way back in if the admin is locked out.
