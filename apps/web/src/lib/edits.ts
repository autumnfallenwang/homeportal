import type { AccessEntry, AdminApp, AppKind, AppIcon as Icon, Person } from "@homeportal/shared";

// What the person and app pages edit, and whether saving would change anything.

/** What the person page edits. */
export interface PersonValues {
  name: string;
  email: string;
  access: AccessEntry[];
  active: boolean;
  isAdmin: boolean;
}

export const valuesOf = (person: Person): PersonValues => ({
  name: person.name,
  email: person.email,
  access: person.access,
  active: person.status !== "paused",
  isAdmin: person.isAdmin,
});

const sameAccess = (a: AccessEntry[], b: AccessEntry[]) =>
  a.length === b.length && a.every((x) => b.some((y) => y.app === x.app && y.role === x.role));

/** The changes from `current`: its details, and its access when that changed. */
export function changesOf(current: Person, values: PersonValues) {
  const details = {
    ...(values.name.trim() !== current.name ? { name: values.name } : {}),
    ...(values.email.trim().toLowerCase() !== current.email ? { email: values.email } : {}),
    ...(values.active !== (current.status === "active")
      ? { status: values.active ? ("active" as const) : ("paused" as const) }
      : {}),
    ...(values.isAdmin !== current.isAdmin ? { isAdmin: values.isAdmin } : {}),
  };
  const access = sameAccess(values.access, current.access) ? null : values.access;
  return { details, access, any: Object.keys(details).length > 0 || access !== null };
}

/** What the app page and the register dialog edit. Roles as typed: "parent, child". */
export interface AppValues {
  name: string;
  description: string;
  url: string;
  icon: Icon;
  kind: AppKind;
  roles: string;
}

export const appValuesOf = (app: AdminApp | null): AppValues => ({
  name: app?.name ?? "",
  description: app?.description ?? "",
  url: app?.url ?? "http://",
  icon: app?.icon ?? "app",
  kind: app?.kind ?? "app",
  roles: app?.roles.join(", ") ?? "",
});

export const appInput = (v: AppValues) => ({
  name: v.name,
  description: v.description,
  url: v.url,
  icon: v.icon,
  kind: v.kind,
  roles: v.kind === "app" ? v.roles.split(/[\s,]+/).filter(Boolean) : [],
});

/** Whether saving would change anything. */
export function appChanged(app: AdminApp, v: AppValues): boolean {
  const next = appInput(v);
  const now = appInput(appValuesOf(app));
  return (
    next.name.trim() !== now.name ||
    next.description.trim() !== now.description ||
    next.url.trim() !== now.url ||
    next.icon !== now.icon ||
    next.kind !== now.kind ||
    next.roles.join() !== now.roles.join()
  );
}
