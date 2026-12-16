import { describe, expect, it } from "vitest";
import {
  APPEARANCE_BOOT_SCRIPT,
  isDark,
  MODE_KEY,
  parseMode,
  parseSize,
  SIZE_KEY,
  scaleOf,
} from "./appearance";

/** Runs the boot script against a fake page: what it leaves on <html>. */
function boot(stored: Record<string, string>, deviceDark: boolean, storageThrows = false) {
  const classes = new Set<string>();
  const style = new Map<string, string>();
  const document = {
    documentElement: {
      classList: {
        toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)),
      },
      style: { setProperty: (name: string, value: string) => void style.set(name, value) },
    },
  };
  const localStorage = {
    getItem: (key: string) => {
      if (storageThrows) throw new Error("SecurityError");
      return stored[key] ?? null;
    },
  };
  const window = { matchMedia: () => ({ matches: deviceDark }) };
  new Function("document", "localStorage", "window", APPEARANCE_BOOT_SCRIPT)(
    document,
    localStorage,
    window,
  );
  return { dark: classes.has("dark"), scale: style.get("--font-scale") ?? null };
}

describe("appearance boot script", () => {
  it("follows the device until a mode is chosen", () => {
    expect(boot({}, true)).toEqual({ dark: true, scale: null });
    expect(boot({}, false)).toEqual({ dark: false, scale: null });
    expect(boot({ [MODE_KEY]: "system" }, true).dark).toBe(true);
  });

  it("keeps the chosen mode whatever the device says", () => {
    expect(boot({ [MODE_KEY]: "light" }, true).dark).toBe(false);
    expect(boot({ [MODE_KEY]: "dark" }, false).dark).toBe(true);
  });

  it("sets the chosen text size, and ignores one it doesn't know", () => {
    expect(boot({ [SIZE_KEY]: "large" }, false).scale).toBe("1.3");
    expect(boot({ [SIZE_KEY]: "medium" }, false).scale).toBe("1.15");
    expect(boot({ [SIZE_KEY]: "huge" }, false).scale).toBe(null);
    expect(boot({ [SIZE_KEY]: "constructor" }, false).scale).toBe(null);
  });

  it("never breaks the page when storage refuses", () => {
    expect(() => boot({}, true, true)).not.toThrow();
  });
});

describe("appearance choices", () => {
  it("reads only known values", () => {
    expect(parseMode("dark")).toBe("dark");
    expect(parseMode("purple")).toBe("system");
    expect(parseMode(null)).toBe("system");
    expect(parseSize("large")).toBe("large");
    expect(parseSize("0.5")).toBe("small");
  });

  it("works out dark and the scale", () => {
    expect(isDark("system", true)).toBe(true);
    expect(isDark("light", true)).toBe(false);
    expect(isDark("dark", false)).toBe(true);
    expect(scaleOf("small")).toBe(1);
    expect(scaleOf("large")).toBe(1.3);
  });
});
