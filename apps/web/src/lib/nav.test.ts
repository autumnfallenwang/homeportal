import type { HomeApp, HomeResponse } from "@homeportal/shared";
import { describe, expect, it } from "vitest";
import {
  groupOpen,
  inSettings,
  isActive,
  mainNav,
  type NavGroup,
  parseFolded,
  SETTINGS_ITEM,
  settingsNav,
  unfoldFor,
} from "./nav";

const app = (key: string, name: string): HomeApp => ({
  key,
  name,
  description: "",
  url: `http://${key}.test/`,
  icon: "app",
});

const HOME: HomeResponse = {
  apps: [app("homework", "Homework"), app("homecal", "Calendar")],
  links: [app("argocd", "Argo CD")],
};

const labels = (groups: NavGroup[]) =>
  groups.map((g) => [g.label, g.items.map((i) => i.label)] as const);

describe("mainNav", () => {
  it("gives an admin their apps, the admin tools and Manage", () => {
    expect(labels(mainNav({ isAdmin: true }, HOME))).toEqual([
      [null, ["Home"]],
      ["Your apps", ["Homework", "Calendar"]],
      ["Admin tools", ["Argo CD"]],
      ["Manage", ["People", "Apps", "Sign-ins"]],
    ]);
  });

  it("gives anyone else only Home and their apps, even if a link slipped through", () => {
    expect(labels(mainNav({ isAdmin: false }, HOME))).toEqual([
      [null, ["Home"]],
      ["Your apps", ["Homework", "Calendar"]],
    ]);
  });

  it("leaves out empty groups, and the apps until they load", () => {
    expect(labels(mainNav({ isAdmin: false }, null))).toEqual([[null, ["Home"]]]);
    expect(labels(mainNav({ isAdmin: true }, { apps: [], links: [] }))).toEqual([
      [null, ["Home"]],
      ["Manage", ["People", "Apps", "Sign-ins"]],
    ]);
  });

  it("opens apps at their own address, the tools marked as such", () => {
    const [, apps, tools] = mainNav({ isAdmin: true }, HOME);
    expect(apps?.items[0]).toMatchObject({ href: "http://homework.test/", external: "app" });
    expect(tools?.items[0]).toMatchObject({ href: "http://argocd.test/", external: "tool" });
  });
});

describe("isActive", () => {
  const [top, , , manage] = mainNav({ isAdmin: true }, HOME);
  const home = top?.items[0];
  const people = manage?.items[0];
  if (!home || !people) throw new Error("missing rows");

  it("marks Home only on the front page", () => {
    expect(isActive("/", home)).toBe(true);
    expect(isActive("/admin/people", home)).toBe(false);
  });

  it("marks a row on its page and the pages below it, not on a look-alike", () => {
    expect(isActive("/admin/people", people)).toBe(true);
    expect(isActive("/admin/people/123", people)).toBe(true);
    expect(isActive("/admin/peoplex", people)).toBe(false);
    expect(isActive("/settings/account", SETTINGS_ITEM)).toBe(true);
  });

  it("never marks another site's address or Back", () => {
    const external = { ...people, href: "/", external: "app" as const };
    expect(isActive("/", external)).toBe(false);
    const back = settingsNav()[0]?.items[0];
    expect(back && isActive("/", back)).toBe(false);
  });
});

describe("settingsNav", () => {
  it("is Back, home, then the tabs", () => {
    expect(labels(settingsNav())).toEqual([
      [null, ["Back"]],
      ["Settings", ["Account", "Appearance"]],
    ]);
    expect(settingsNav()[0]?.items[0]?.href).toBe("/");
  });

  it("covers /settings and below only", () => {
    expect(inSettings("/settings")).toBe(true);
    expect(inSettings("/settings/appearance")).toBe(true);
    expect(inSettings("/settingsx")).toBe(false);
    expect(inSettings("/")).toBe(false);
  });
});

describe("folding groups", () => {
  const groups = mainNav({ isAdmin: true }, HOME);
  const manage = groups[3] as NavGroup;
  const top = groups[0] as NavGroup;

  it("opens all groups until one is folded; the top rows never fold", () => {
    expect(groupOpen(manage, new Set())).toBe(true);
    expect(groupOpen(manage, new Set(["manage"]))).toBe(false);
    expect(groupOpen(top, new Set(["manage", "apps", "tools"]))).toBe(true);
  });

  it("opens the folded group of the page you arrive at, and leaves the rest", () => {
    const folded = new Set(["manage", "apps"]);
    expect([...unfoldFor(groups, folded, "/admin/sign-ins")]).toEqual(["apps"]);
    expect(unfoldFor(groups, folded, "/")).toBe(folded);
    expect(unfoldFor(groups, new Set<string>(), "/admin/people")).toEqual(new Set());
  });

  it("reads what was stored, and nothing from a broken or foreign value", () => {
    expect([...parseFolded('["manage","apps","bogus",1]')]).toEqual(["manage", "apps"]);
    expect(parseFolded("{")).toEqual(new Set());
    expect(parseFolded('{"manage":true}')).toEqual(new Set());
    expect(parseFolded(null)).toEqual(new Set());
  });
});
