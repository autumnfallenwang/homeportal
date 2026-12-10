import type { AccessEntry, AdminApp, FamilyRole } from "@homeportal/shared";

export const FAMILY_ROLE_LABEL: Record<FamilyRole, string> = { parent: "Parent", kid: "Kid" };

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : words;
  return letters.map((w) => [...(w ?? "")][0]?.toUpperCase() ?? "").join("") || "?";
}

export function greeting(hour: number): string {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

/** "Calendar (member), News": what a person can open, in the apps' own order. */
export function accessSummary(access: AccessEntry[], apps: AdminApp[]): string {
  const parts = apps.flatMap((app) => {
    const entry = access.find((e) => e.app === app.key);
    return entry ? [entry.role ? `${app.name} (${entry.role})` : app.name] : [];
  });
  return parts.length ? parts.join(", ") : "No apps";
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

/** "Safari on iPhone", as far as the browser says. */
export function deviceName(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const has = (text: string) => userAgent.includes(text);
  const browser = has("Edg/")
    ? "Edge"
    : has("Firefox/") || has("FxiOS/")
      ? "Firefox"
      : has("Chrome/") || has("CriOS/")
        ? "Chrome"
        : has("Safari/")
          ? "Safari"
          : "A program";
  const system = has("iPhone")
    ? "iPhone"
    : has("iPad")
      ? "iPad"
      : has("Android")
        ? "Android"
        : has("Mac OS X")
          ? "Mac"
          : has("Windows")
            ? "Windows"
            : has("Linux")
              ? "Linux"
              : null;
  return system ? `${browser} on ${system}` : browser;
}
