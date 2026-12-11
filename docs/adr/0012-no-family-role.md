# 0012: No family role: a portal admin setting, and access and a role per app

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Each person had a family role, Parent or Kid. It gave no access by itself: it only picked the apps and roles a new
person started with, from a Defaults screen ([ADR 0005](0005-access-per-app-closed-by-default.md)). No app needed it.
Where parent and child matter, the app's own role already says so: homework's parent and child, homeparentcontrol's
parent. "Parent" also suggested that it granted something.

## Decision

- **A person has two settings in the portal:** portal admin or not ([ADR 0008](0008-portal-admin-separate-from-parent.md)),
  and active or paused.
- **For each app, a person has access or not,** and one of the roles that app offers, if it has any.
- **A new person opens nothing.** The admin ticks each app and picks its role, in the same form that adds them. The
  admin setting can be given there too.
- **No family role and no defaults.** The `family_role` column, the defaults table and the Defaults screen are removed,
  and apps no longer get a family role from the family list.

## Alternatives considered

- **Keep the family role for the defaults.** It saves a few clicks for each new person, in a family that adds someone a
  handful of times ever, at the cost of a setting that looks like it grants access and doesn't.
- **Named templates of apps and roles.** The same saving with more to build. Not needed at this size.

## Consequences

- Replaces the defaults part of ADR 0005. The rest of it stands: access per app, closed by default.
- If an app later needs to treat children differently, it adds a role of its own, such as homecal's `child`.
- The first admin starts with no app open, and gives themselves access like anyone else.
