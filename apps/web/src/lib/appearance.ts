/**
 * Appearance: light, dark or the device's choice, and a text size. Parent Control's Appearance tab, for the portal
 * alone: the portal doesn't set anything for the other apps.
 *
 * Per browser, not per account: the kitchen tablet and a parent's laptop can differ, and nothing here is worth a server
 * round-trip. Stored in `localStorage`, read by the boot script below before the first paint, and by `AppearanceSync`
 * afterwards.
 */

export const THEME_MODES = ["light", "dark", "system"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const TEXT_SIZES = [
  { key: "small", label: "Small", scale: 1 },
  { key: "medium", label: "Medium", scale: 1.15 },
  { key: "large", label: "Large", scale: 1.3 },
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]["key"];

export const MODE_KEY = "homeportal.appearance.mode";
export const SIZE_KEY = "homeportal.appearance.size";
/** Fired on `window` after either choice is written in this tab. */
export const APPEARANCE_EVENT = "homeportal-appearance";

export const parseMode = (raw: unknown): ThemeMode =>
  THEME_MODES.includes(raw as ThemeMode) ? (raw as ThemeMode) : "system";

export const parseSize = (raw: unknown): TextSize =>
  TEXT_SIZES.some((s) => s.key === raw) ? (raw as TextSize) : "small";

export const scaleOf = (size: TextSize): number =>
  TEXT_SIZES.find((s) => s.key === size)?.scale ?? 1;

export const isDark = (mode: ThemeMode, deviceDark: boolean): boolean =>
  mode === "dark" || (mode === "system" && deviceDark);

const SCALES = Object.fromEntries(TEXT_SIZES.map((s) => [s.key, s.scale]));

/**
 * Runs in `<head>` before the page paints, so dark mode never flashes white first.
 *
 * Plain ES5 in a string, and every failure swallowed: storage can throw in a private window, and a theme is never
 * worth a broken page.
 */
export const APPEARANCE_BOOT_SCRIPT = `(function(){try{var d=document.documentElement;var m=localStorage.getItem(${JSON.stringify(MODE_KEY)});var dark=m==="dark"||(m!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);d.classList.toggle("dark",dark);var s=${JSON.stringify(SCALES)}[localStorage.getItem(${JSON.stringify(SIZE_KEY)})];if(typeof s==="number"){d.style.setProperty("--font-scale",String(s));}}catch(e){}})();`;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const readMode = (): ThemeMode => parseMode(read(MODE_KEY));
export const readSize = (): TextSize => parseSize(read(SIZE_KEY));

const deviceDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Puts the choices on the page: the stored ones unless given. */
export function applyAppearance(mode = readMode(), size = readSize()): void {
  const root = document.documentElement;
  root.classList.toggle("dark", isDark(mode, deviceDark()));
  root.style.setProperty("--font-scale", String(scaleOf(size)));
}

export function saveAppearance(change: { mode?: ThemeMode; size?: TextSize }): void {
  const mode = change.mode ?? readMode();
  const size = change.size ?? readSize();
  try {
    window.localStorage.setItem(MODE_KEY, mode);
    window.localStorage.setItem(SIZE_KEY, size);
  } catch {
    // A private window may refuse: the choice then lasts until the page is left.
  }
  applyAppearance(mode, size);
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: { mode, size } }));
}
