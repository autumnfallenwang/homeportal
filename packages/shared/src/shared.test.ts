import { describe, expect, it } from "vitest";
import { AccessList, AppUrl, CreateAppInput, Email, SetupInput } from "./index.js";

describe("input rules", () => {
  it("keeps emails trimmed and in lower case", () => {
    expect(Email.parse(" Sam@Example.com ")).toBe("sam@example.com");
    expect(Email.safeParse("not an email").success).toBe(false);
  });

  it("takes only http and https app addresses", () => {
    expect(AppUrl.safeParse("http://homework.arch.internal").success).toBe(true);
    for (const bad of ["javascript:alert(1)", "homework", "ftp://x", "http://user:pw@x.y"])
      expect(AppUrl.safeParse(bad).success, bad).toBe(false);
  });

  it("refuses the same app or role twice", () => {
    expect(
      AccessList.safeParse([
        { app: "homework", role: "child" },
        { app: "homework", role: "parent" },
      ]).success,
    ).toBe(false);
    const app = { key: "homework", name: "Homework", url: "http://x.y" };
    expect(CreateAppInput.safeParse({ ...app, roles: ["a", "a"] }).success).toBe(false);
    expect(CreateAppInput.parse(app)).toMatchObject({ roles: [], kind: "app", usesPortal: false });
  });

  it("refuses a short password", () => {
    const admin = { name: "A", email: "a@example.com" };
    expect(SetupInput.safeParse({ ...admin, password: "short" }).success).toBe(false);
    expect(SetupInput.safeParse({ ...admin, password: "long enough" }).success).toBe(true);
  });
});
