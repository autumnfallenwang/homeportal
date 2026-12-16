import type { AdminApp, Person } from "@homeportal/shared";
import { describe, expect, it } from "vitest";
import { appChanged, appInput, appValuesOf, changesOf, valuesOf } from "./edits";

const SAM: Person = {
  id: "p1",
  name: "Sam",
  email: "sam@example.com",
  isAdmin: false,
  status: "active",
  hasPassword: true,
  lastSignInAt: null,
  access: [
    { app: "homework", role: "child" },
    { app: "homenews", role: null },
  ],
};

describe("changesOf (a person)", () => {
  it("finds nothing to save in what was loaded", () => {
    expect(changesOf(SAM, valuesOf(SAM))).toEqual({ details: {}, access: null, any: false });
  });

  it("ignores spaces around the name, case in the email and the order of access", () => {
    const values = {
      ...valuesOf(SAM),
      name: "  Sam ",
      email: " SAM@Example.com",
      access: [...SAM.access].reverse(),
    };
    expect(changesOf(SAM, values).any).toBe(false);
  });

  it("sends only what changed", () => {
    expect(changesOf(SAM, { ...valuesOf(SAM), active: false, isAdmin: true }).details).toEqual({
      status: "paused",
      isAdmin: true,
    });
    const access = [{ app: "homework", role: "parent" }];
    expect(changesOf(SAM, { ...valuesOf(SAM), access })).toMatchObject({
      details: {},
      access,
      any: true,
    });
  });

  it("reads a paused person as not active, and resuming as a change", () => {
    const paused = { ...SAM, status: "paused" as const };
    expect(valuesOf(paused).active).toBe(false);
    expect(changesOf(paused, { ...valuesOf(paused), active: true }).details).toEqual({
      status: "active",
    });
  });
});

const HOMEWORK: AdminApp = {
  key: "homework",
  name: "Homework",
  description: "Classes",
  url: "http://homework.test",
  icon: "book",
  kind: "app",
  roles: ["parent", "child"],
  hasSecret: true,
};

describe("app edits", () => {
  it("finds nothing to save in what was loaded, nor in spaces", () => {
    expect(appChanged(HOMEWORK, appValuesOf(HOMEWORK))).toBe(false);
    expect(appChanged(HOMEWORK, { ...appValuesOf(HOMEWORK), name: " Homework " })).toBe(false);
    expect(appChanged(HOMEWORK, { ...appValuesOf(HOMEWORK), roles: "parent,  child" })).toBe(false);
  });

  it("notices each field", () => {
    const v = appValuesOf(HOMEWORK);
    for (const patch of [
      { name: "Schoolwork" },
      { description: "" },
      { url: "http://homework.test/x" },
      { icon: "news" as const },
      { kind: "link" as const },
      { roles: "child, parent" },
    ])
      expect(appChanged(HOMEWORK, { ...v, ...patch }), JSON.stringify(patch)).toBe(true);
  });

  it("drops roles for an admin tool, and reads the typed list", () => {
    expect(appInput({ ...appValuesOf(HOMEWORK), kind: "link" }).roles).toEqual([]);
    expect(appInput({ ...appValuesOf(HOMEWORK), roles: " parent ,child,, " }).roles).toEqual([
      "parent",
      "child",
    ]);
  });

  it("starts a new app empty, at an http address", () => {
    expect(appValuesOf(null)).toEqual({
      name: "",
      description: "",
      url: "http://",
      icon: "app",
      kind: "app",
      roles: "",
    });
  });
});
