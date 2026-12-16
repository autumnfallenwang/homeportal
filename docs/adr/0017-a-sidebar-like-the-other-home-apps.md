# 0017 — A sidebar like the other home apps

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** the user

## Context

With every home app moved (M8–M12), the user asked for the portal's look to match the other home apps: their header,
their sidebar, and the people and apps settings out in the sidebar rather than behind a menu.

Until now the portal had a top bar with a round avatar menu. People, Apps and Sign-ins sat behind it: the avatar, then
"People and apps", then a tab bar. Changing your password was in the same menu.

The other home apps share one shape:
- **homework and Parent Control:** a left sidebar with the app's name at the top, its pages, then Settings and the
  signed-in person pinned to the bottom. Under Settings the sidebar swaps to Back and the settings tabs. Parent Control
  folds it into a top bar on phones.
- **homenews:** the same layout, written down in its `docs/ui-shell-memo.md`, plus a slim title bar over each page and
  sidebar groups that fold.

Each app keeps its own accent and fonts; only the layout is shared.

Other app portals point the same way:
- **Okta and Microsoft My Apps:** the front page is the app launcher, with apps grouped into sections.
- **authentik and Okta's admin side:** people, applications and a sign-in log, each its own area, with each person or
  app on its own page rather than in a pop-up.

## Decision

**The portal takes the home apps' layout: a sidebar, and a slim title bar on each page.**

- **The main sidebar:** Home; then three groups that fold, each folded group showing how many rows it hides:
  - **Your apps:** the apps you can open. They are also tiles on the front page.
  - **Admin tools:** Argo CD and Grafana, for admins.
  - **Manage:** People, Apps and Sign-ins, for admins.
- **The bottom of the sidebar:** Settings, then you (initials, name, Admin or Member) with a sign-out button.
- **Settings:** the sidebar swaps to Back and its tabs, as in homework:
  - **Account:** your name, email and role, then your password. This replaces `/account`, which forwards here.
  - **Appearance:** Light, Dark or System, and Small, Medium or Large text, as in Parent Control.
- **Folding:**
  - Folded groups are remembered in the browser.
  - Arriving at a page opens the group it is in.
  - On wide screens the whole sidebar folds into a strip of icons, also remembered.
- **Phones:** the sidebar is a menu, opened from the title bar.
- **Admin pages** become pages rather than pop-ups:
  - Each person has a page: their details, access, password link and recent sign-ins.
  - Each app has a page: its details, who can open it, its secret, and removing it.
  - Lists are plain rows rather than boxed cards.
  - Adding a person or registering an app stays a short dialog.
- **Sign-ins:** filters by person, or failed sign-ins only.

**Appearance is the portal's alone (the user, 2026-12-15).** The portal is the way in, with no say over the other apps;
each keeps its own Appearance. The choices are saved per browser, not per account, as in Parent Control: the kitchen
tablet and a laptop can differ. A script in the page head applies them before the page draws, so dark mode never
flashes white first.

## Consequences

- People, Apps and Sign-ins are one click away for an admin; a child sees only Home, their apps and Settings.
- The portal reads like the apps it opens, and new apps land in "Your apps" without crowding Manage.
- The sidebar is the portal's own, about 300 lines, in the style of homework and Parent Control. It doesn't use
  homenews's vendored shadcn sidebar: that one is built on Base UI, while the portal is on Radix.
- What doesn't change:
  - Sign-in, set-password and the password-again page stay as cards without the sidebar.
  - Signing out still ends the Argo CD and Grafana sessions at once (ADR 0016).
  - Admin pages still refuse non-admins, and the API still checks every call.
  - All earlier addresses still work.
