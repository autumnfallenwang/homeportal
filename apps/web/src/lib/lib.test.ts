import type { AdminApp } from "@homeportal/shared";
import { describe, expect, it } from "vitest";
import { accessSummary, deviceName, greeting, initials } from "./format";
import { sentBackJustNow } from "./return-loop";
import { signOutOfApps } from "./sign-out";

describe("sentBackJustNow", () => {
  const store = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  };

  it("catches a second trip to the same app within seconds, on any page", () => {
    const s = store();
    expect(sentBackJustNow(s, "http://homenews.x/a", 1_000)).toBe(false);
    expect(sentBackJustNow(s, "http://homenews.x/b", 3_000)).toBe(true);
  });

  it("lets another app, or a later trip, through", () => {
    const s = store();
    sentBackJustNow(s, "http://homenews.x/", 1_000);
    expect(sentBackJustNow(s, "http://homework.x/", 2_000)).toBe(false);
    expect(sentBackJustNow(s, "http://homework.x/", 60_000)).toBe(false);
  });

  it("survives a broken note", () => {
    const s = store();
    s.setItem("homeportal.sent-back", "{oops");
    expect(sentBackJustNow(s, "http://homenews.x/", 1_000)).toBe(false);
  });
});

describe("format", () => {
  it("initials", () => {
    expect(["Sam", "Ann Marie Lee", " ", "élan"].map(initials)).toEqual(["S", "AL", "?", "É"]);
  });

  it("greeting", () => {
    expect([2, 8, 13, 21].map(greeting)).toEqual([
      "Good evening",
      "Good morning",
      "Good afternoon",
      "Good evening",
    ]);
  });

  it("accessSummary follows the apps' order", () => {
    const apps = [
      { key: "homecal", name: "Calendar" },
      { key: "homenews", name: "News" },
    ] as AdminApp[];
    const access = [
      { app: "homenews", role: null },
      { app: "homecal", role: "member" },
    ];
    expect(accessSummary(access, apps)).toBe("Calendar (member), News");
    expect(accessSummary([], apps)).toBe("No apps");
  });

  it("deviceName", () => {
    expect(
      deviceName(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iPhone");
    expect(deviceName("curl/8.0")).toBe("A program");
    expect(deviceName(null)).toBe("Unknown device");
  });
});

describe("signOutOfApps", () => {
  it("calls each app's sign-out address with its cookies, without reading the answer", async () => {
    const calls: Array<[string, RequestInit]> = [];
    await signOutOfApps(["http://argocd.x/auth/logout", "http://grafana.x/logout"], {
      fetcher: async (url, init) => void calls.push([url, init]),
    });
    expect(calls.map(([url]) => url)).toEqual([
      "http://argocd.x/auth/logout",
      "http://grafana.x/logout",
    ]);
    for (const [, init] of calls) {
      expect(init).toMatchObject({ mode: "no-cors", credentials: "include", cache: "no-store" });
    }
  });

  it("goes on when an app fails, or doesn't answer within the wait", async () => {
    const started = Date.now();
    await signOutOfApps(["http://down.x/logout", "http://slow.x/logout"], {
      fetcher: (url) =>
        url.includes("down") ? Promise.reject(new TypeError("down")) : new Promise(() => {}),
      waitMs: 50,
    });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("calls nothing that isn't an http address, and nothing at all for no apps", async () => {
    const calls: string[] = [];
    const fetcher = async (url: string) => void calls.push(url);
    await signOutOfApps([], { fetcher });
    await signOutOfApps(["javascript:alert(1)", "/relative"], { fetcher });
    expect(calls).toEqual([]);
  });
});
