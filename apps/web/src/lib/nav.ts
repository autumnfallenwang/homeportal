import type { AppIcon, HomeResponse, Me } from "@homeportal/shared";

/** The sidebar's own icons. Apps bring theirs (`AppIcon`). */
export type Glyph =
  | "home"
  | "people"
  | "apps"
  | "sign-ins"
  | "settings"
  | "back"
  | "account"
  | "appearance";

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: { glyph: Glyph } | { app: AppIcon };
  /** Another site: a plain link, never "current". Argo CD and Grafana get an arrow. */
  external?: "app" | "tool";
}

export type GroupId = "apps" | "tools" | "manage" | "settings";

export interface NavGroup {
  /** Null: the rows above every group (Home, Back), which never fold. */
  id: GroupId | null;
  label: string | null;
  /** Whether a click on the label folds it. */
  foldable: boolean;
  items: NavItem[];
}

export const SETTINGS_PATH = "/settings";

export const inSettings = (pathname: string) =>
  pathname === SETTINGS_PATH || pathname.startsWith(`${SETTINGS_PATH}/`);

/** The main sidebar: what this person can open, then what an admin manages. */
export function mainNav(me: Pick<Me, "isAdmin">, home: HomeResponse | null): NavGroup[] {
  const groups: NavGroup[] = [
    {
      id: null,
      label: null,
      foldable: false,
      items: [{ key: "home", label: "Home", href: "/", icon: { glyph: "home" } }],
    },
  ];
  if (home?.apps.length)
    groups.push({
      id: "apps",
      label: "Your apps",
      foldable: true,
      items: home.apps.map((app) => ({
        key: `app:${app.key}`,
        label: app.name,
        href: app.url,
        icon: { app: app.icon },
        external: "app",
      })),
    });
  // The API sends links only to admins; checking here too keeps a stray one off a child's sidebar.
  if (me.isAdmin && home?.links.length)
    groups.push({
      id: "tools",
      label: "Admin tools",
      foldable: true,
      items: home.links.map((app) => ({
        key: `tool:${app.key}`,
        label: app.name,
        href: app.url,
        icon: { app: app.icon },
        external: "tool",
      })),
    });
  if (me.isAdmin)
    groups.push({
      id: "manage",
      label: "Manage",
      foldable: true,
      items: [
        { key: "people", label: "People", href: "/admin/people", icon: { glyph: "people" } },
        { key: "apps", label: "Apps", href: "/admin/apps", icon: { glyph: "apps" } },
        {
          key: "sign-ins",
          label: "Sign-ins",
          href: "/admin/sign-ins",
          icon: { glyph: "sign-ins" },
        },
      ],
    });
  return groups;
}

/** Pinned to the bottom of the main sidebar. */
export const SETTINGS_ITEM: NavItem = {
  key: "settings",
  label: "Settings",
  href: SETTINGS_PATH,
  icon: { glyph: "settings" },
};

export const SETTINGS_TABS: NavItem[] = [
  { key: "account", label: "Account", href: "/settings/account", icon: { glyph: "account" } },
  {
    key: "appearance",
    label: "Appearance",
    href: "/settings/appearance",
    icon: { glyph: "appearance" },
  },
];

/** Under /settings the sidebar is Back and the tabs, as in homework and Parent Control. */
export function settingsNav(): NavGroup[] {
  return [
    {
      id: null,
      label: null,
      foldable: false,
      // Always home, never history: each tab is a history entry, so "back" would step through the tabs.
      items: [{ key: "back", label: "Back", href: "/", icon: { glyph: "back" } }],
    },
    { id: "settings", label: "Settings", foldable: false, items: SETTINGS_TABS },
  ];
}

/** The row for the page on screen: Home only at "/", the others for their pages below them too. */
export function isActive(pathname: string, item: NavItem): boolean {
  if (item.external || item.key === "back") return false;
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export const groupOpen = (group: NavGroup, folded: ReadonlySet<string>): boolean =>
  !group.foldable || !group.id || !folded.has(group.id);

/**
 * On arriving at a page, its folded group opens, so you can see where you are. Folding it again there sticks: that
 * was asked for. The same set when nothing changes.
 */
export function unfoldFor<T extends ReadonlySet<string>>(
  groups: NavGroup[],
  folded: T,
  pathname: string,
): T | Set<string> {
  const holding = groups.filter(
    (g) => g.id && folded.has(g.id) && g.items.some((item) => isActive(pathname, item)),
  );
  if (holding.length === 0) return folded;
  const next = new Set(folded);
  for (const g of holding) if (g.id) next.delete(g.id);
  return next;
}

export const FOLDED_GROUPS_KEY = "homeportal.sidebar.folded-groups";
export const FOLDED_SIDEBAR_KEY = "homeportal.sidebar.folded";

/** The folded groups as stored; anything unreadable is none. */
export function parseFolded(raw: string | null): Set<GroupId> {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return new Set();
    return new Set(
      value.filter((v): v is GroupId => v === "apps" || v === "tools" || v === "manage"),
    );
  } catch {
    return new Set();
  }
}
