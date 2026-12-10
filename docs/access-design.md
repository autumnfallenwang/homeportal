# Sign-in and Access Design

How a person signs in, how an app knows who they are, and what the portal stores. The decisions behind this are ADRs
[0003](adr/0003-portal-owns-people-access-and-roles.md), [0004](adr/0004-one-portal-session.md),
[0005](adr/0005-access-per-app-closed-by-default.md) and [0007](adr/0007-one-shared-portal-check.md). Parts marked
*proposed* are still open in [plan.md](plan.md).

---

## Opening an app

```
Open homework.arch.internal
  → homework asks the portal: "who is this, and can they use homework?"
      signed in, has access  → person and role → homework opens
      signed in, no access   → "no access" page with a link to the portal
      not signed in, expired → portal sign-in → back to homework
```

Clicking an app on the portal's front page is the same: the app makes the same check.

## Who does what

| | Portal | App |
|---|---|---|
| Who is this person? | decides | asks |
| Can they open this app, and as what role? | decides | asks, then enforces |
| What can that role see and do? | doesn't know | decides and enforces |
| App data: events, homework, rules, colors | doesn't store | stores |

## Example: adding a kid

1. A portal admin adds the person and picks **Kid**. The defaults fill in, and any line can be changed:

   | App | Access | Role |
   |---|---|---|
   | homecal | yes | member |
   | homework | yes | child |
   | homenews | no | - |

2. homecal gets the person from the family list, so events can be assigned to them straight away.
3. In homework, a parent links them once to their student profile.
4. The person signs in to the portal and sees homecal and homework.

## What the portal stores (*proposed*)

| Table | One row per | Key fields |
|---|---|---|
| `users`, `sessions`, `accounts`, `verifications` | Better Auth | name, email, password hash; family role, active or paused, portal admin |
| `apps` | registered app | key (`homework`), name, URL, icon, the roles it offers |
| `access` | person and app | role, if the app has roles |
| `access_defaults` | family role and app | the role filled in for a new person |
| `sign_in_log` | sign-in attempt | person, time, result |

Argo CD and Grafana are also rows in `apps`, but the portal only shows their links.

## What apps call (*proposed*)

Both calls go from the app's API to the portal's API, inside the cluster. Apps don't write the check themselves: they
install the shared package ([ADR 0007](adr/0007-one-shared-portal-check.md)).

| Call | Sends | Gets back |
|---|---|---|
| **Check** | the person's cookie or token, and the app's key | person ID, name, email and role; or "not signed in"; or "no access" |
| **Family list** | the app's own secret, since background jobs have no signed-in person | the people with access to that app |

## Security rules

- **Closed by default.** If there's no access entry, or the check fails for any reason, the answer is no.
- **The check runs in the app's API,** on every route that isn't public.
- **The portal only sends people back to registered app URLs,** so a link can't send them to another site after sign-in.
- **The cookie** can't be read by scripts (`HttpOnly`), has its own name, and is sent only over HTTPS once we have it.
- **Apps accept changes only from their own web address.** The shared cookie is sent with requests from any
  `arch.internal` page, so the cookie alone doesn't prove where a request came from.
- **Password guessing is limited,** and reset links work once and expire.
- **A reset command,** run with `kubectl exec`, is the way back in if the admin is locked out.
