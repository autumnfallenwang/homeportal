import type { AdminApp } from "@homeportal/shared";
import { describe, expect, it } from "vitest";
import { accessSummary, deviceName, greeting, initials } from "./format";
import { sentBackJustNow } from "./return-loop";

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
