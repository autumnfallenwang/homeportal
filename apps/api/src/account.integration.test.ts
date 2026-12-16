// Signing in, password links and the limits around them, against Postgres.
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { closeDb, db } from "./db/index.js";
import { sessions, signInLog, users, verifications } from "./db/schema.js";
import { pruneSessions } from "./services/session-life.js";
import { MAX_WRONG } from "./services/sign-in.js";
import {
  ADMIN,
  addPerson,
  browser,
  hasTestDb,
  KID_PASSWORD,
  passwordToken,
  resetDb,
  withAdmin,
} from "./test/db.js";

const SAM = {
  name: "Sam",
  email: "sam@example.com",
  access: [{ app: "homework", role: "child" }],
};

describe.skipIf(!hasTestDb)("account (integration)", () => {
  const app = createApp();
  beforeEach(resetDb);
  afterAll(closeDb);

  it("first run creates one admin, then closes", async () => {
    const b = browser(app);
    expect(await (await b.get("/api/public/setup-state")).json()).toEqual({ needsAdmin: true });
    // Ten at once: exactly one wins.
    const tries = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        browser(app).post("/api/public/setup", { ...ADMIN, email: `a${i}@example.com` }),
      ),
    );
    expect(tries.map((r) => r.status).sort()).toEqual([200, ...Array(9).fill(409)]);
    expect(await (await b.get("/api/public/setup-state")).json()).toEqual({ needsAdmin: false });
    const people = await db.select().from(users);
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ isAdmin: true, status: "active" });
  });

  it("signs in with its own HttpOnly cookie, and out again", async () => {
    await withAdmin(app);
    const b = browser(app);
    expect((await b.get("/api/me")).status).toBe(401);
    const res = await b.post("/api/public/sign-in", { ...ADMIN, email: " ALEX@example.com " });
    expect(res.status).toBe(200);
    const [cookie = ""] = res.headers.getSetCookie();
    expect(cookie).toMatch(/^homeportal\.session_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    // The session is in the cookie only, never where a script can read it.
    expect(await res.json()).toEqual({ ok: true });
    expect(await (await b.get("/api/me")).json()).toMatchObject({ name: "Alex", isAdmin: true });

    const before = b.cookie();
    expect((await b.post("/api/sign-out")).status).toBe(200);
    expect((await b.get("/api/me")).status).toBe(401);
    // The session itself is gone, not just the cookie.
    expect((await app.request("/api/me", { headers: { cookie: before } })).status).toBe(401);
  });

  it("says the same for a wrong password and an unknown email", async () => {
    await withAdmin(app);
    const wrong = await browser(app).post("/api/public/sign-in", {
      ...ADMIN,
      password: "nope nope",
    });
    const nobody = await browser(app).post("/api/public/sign-in", {
      email: "nobody@example.com",
      password: "nope nope",
    });
    expect([wrong.status, nobody.status]).toEqual([400, 400]);
    expect(await wrong.json()).toEqual(await nobody.json());
  });

  it("limits guessing per email, even when the guesses come at once", async () => {
    await withAdmin(app);
    const guess = (email: string) =>
      browser(app).post("/api/public/sign-in", { email, password: "wrong wrong" });
    const statuses = (
      await Promise.all(Array.from({ length: MAX_WRONG + 5 }, () => guess(ADMIN.email)))
    ).map((r) => r.status);
    expect(statuses.filter((s) => s === 400)).toHaveLength(MAX_WRONG);
    expect(statuses.filter((s) => s === 429)).toHaveLength(5);
    // Now even the right password waits. Someone else's sign-in doesn't.
    expect((await browser(app).post("/api/public/sign-in", ADMIN)).status).toBe(429);
    expect((await guess("other@example.com")).status).toBe(400);
    // After the window it works again.
    await db.update(signInLog).set({ at: sql`now() - interval '16 minutes'` });
    expect((await browser(app).post("/api/public/sign-in", ADMIN)).status).toBe(200);
  });

  it("a good sign-in clears the count, and changing the password has the same limit", async () => {
    const admin = await withAdmin(app);
    const change = (currentPassword: string) =>
      admin.post("/api/me/password", { currentPassword, newPassword: "a new password" });
    for (let i = 0; i < MAX_WRONG - 1; i++) expect((await change("wrong wrong")).status).toBe(400);
    expect((await browser(app).post("/api/public/sign-in", ADMIN)).status).toBe(200);
    for (let i = 0; i < MAX_WRONG; i++) expect((await change("wrong wrong")).status).toBe(400);
    expect((await change(ADMIN.password)).status).toBe(429);
  });

  it("changes the password: other devices are signed out, this one stays", async () => {
    const admin = await withAdmin(app);
    const other = browser(app);
    await other.post("/api/public/sign-in", ADMIN);
    const res = await admin.post("/api/me/password", {
      currentPassword: ADMIN.password,
      newPassword: "a new password",
    });
    expect(res.status).toBe(200);
    expect((await admin.get("/api/me")).status).toBe(200);
    expect((await other.get("/api/me")).status).toBe(401);
    expect((await browser(app).post("/api/public/sign-in", ADMIN)).status).toBe(400);
  });

  it("a password link works once, and the database doesn't hold the token", async () => {
    const admin = await withAdmin(app);
    const { id } = (await (await admin.post("/api/admin/people", SAM)).json()) as { id: string };
    // No password yet, so no way in.
    const early = await browser(app).post("/api/public/sign-in", {
      ...SAM,
      password: KID_PASSWORD,
    });
    expect(early.status).toBe(400);

    const token = await passwordToken(admin, id);
    const stored = await db.select().from(verifications);
    expect(JSON.stringify(stored)).not.toContain(token);

    const b = browser(app);
    expect(await (await b.post("/api/public/password-link", { token })).json()).toEqual({
      name: "Sam",
      email: "sam@example.com",
    });
    expect((await b.post("/api/public/set-password", { token, password: "short" })).status).toBe(
      400,
    );
    const tries = await Promise.all(
      [1, 2, 3].map(() =>
        browser(app).post("/api/public/set-password", { token, password: KID_PASSWORD }),
      ),
    );
    expect(tries.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await b.post("/api/public/password-link", { token })).status).toBe(404);
    expect((await b.post("/api/public/sign-in", { ...SAM, password: KID_PASSWORD })).status).toBe(
      200,
    );
  });

  it("a newer link or time ends an older one", async () => {
    const admin = await withAdmin(app);
    const { id } = (await (await admin.post("/api/admin/people", SAM)).json()) as { id: string };
    const first = await passwordToken(admin, id);
    const second = await passwordToken(admin, id);
    const open = (token: string) => browser(app).post("/api/public/password-link", { token });
    expect((await open(first)).status).toBe(404);
    expect((await open(second)).status).toBe(200);
    await db.update(verifications).set({ expiresAt: sql`now() - interval '1 second'` });
    expect((await open(second)).status).toBe(404);
    const late = await browser(app).post("/api/public/set-password", {
      token: second,
      password: KID_PASSWORD,
    });
    expect(late.status).toBe(404);
  });

  it("a reset signs the person out everywhere, and gets past the guessing limit", async () => {
    const admin = await withAdmin(app);
    const sam = await addPerson(app, admin, SAM);
    for (let i = 0; i < MAX_WRONG; i++)
      await browser(app).post("/api/public/sign-in", { ...SAM, password: "wrong wrong" });
    const token = await passwordToken(admin, sam.id);
    const fresh = browser(app);
    const set = await fresh.post("/api/public/set-password", { token, password: "brand new one" });
    expect(set.status).toBe(200);
    expect((await fresh.get("/api/me")).status).toBe(200);
    expect((await sam.browser.get("/api/me")).status).toBe(401);
  });

  it("pausing ends the sessions and links at once; the right password says why", async () => {
    const admin = await withAdmin(app);
    const sam = await addPerson(app, admin, SAM);
    const token = await passwordToken(admin, sam.id);
    await admin.patch(`/api/admin/people/${sam.id}`, { status: "paused" });
    expect((await sam.browser.get("/api/me")).status).toBe(401);
    expect(await db.select().from(sessions).where(eq(sessions.userId, sam.id))).toHaveLength(0);
    expect((await browser(app).post("/api/public/password-link", { token })).status).toBe(404);
    expect((await admin.post(`/api/admin/people/${sam.id}/password-link`)).status).toBe(409);

    const signIn = (password: string) =>
      browser(app).post("/api/public/sign-in", { email: SAM.email, password });
    expect((await signIn(KID_PASSWORD)).status).toBe(403);
    expect((await signIn("wrong wrong")).status).toBe(400);
    await admin.patch(`/api/admin/people/${sam.id}`, { status: "active" });
    expect((await signIn(KID_PASSWORD)).status).toBe(200);
  });

  describe("how long a session lasts (ADR 0019)", () => {
    const daysLeft = async () => {
      const [row] = await db.select().from(sessions);
      return Math.round(((row?.expiresAt.getTime() ?? 0) - Date.now()) / 86_400_000);
    };
    const lastActive = async () =>
      (await db.select().from(sessions))[0]?.lastActiveAt.getTime() ?? 0;
    const check = async (cookie: string) =>
      (await (
        await app.request("/internal/check", {
          method: "POST",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({ app: "homework" }),
        })
      ).json()) as { status: string };

    it("★ 30 days from signing in, never extended by use, then over", async () => {
      const admin = await withAdmin(app);
      expect(await daysLeft()).toBe(30);
      // As if signed in 20 days ago: the old rule renewed it on the next portal page.
      await db.update(sessions).set({ expiresAt: sql`now() + interval '10 days'` });
      const me = await admin.get("/api/me");
      expect(me.status).toBe(200);
      expect(me.headers.getSetCookie().join()).not.toMatch(/homeportal\.session_token=/);
      await check(admin.cookie());
      expect(await daysLeft()).toBe(10);

      await db.update(sessions).set({ expiresAt: sql`now() - interval '1 minute'` });
      expect((await admin.get("/api/me")).status).toBe(401);
      expect((await check(admin.cookie())).status).toBe("signed_out");
    });

    it("★ ends after 7 days unused, for the portal and every app, and the row goes", async () => {
      const admin = await withAdmin(app);
      await db.update(sessions).set({ lastActiveAt: sql`now() - interval '7 days 1 hour'` });
      expect((await check(admin.cookie())).status).toBe("signed_out");
      expect(await db.select().from(sessions)).toEqual([]);
      expect((await admin.get("/api/me")).status).toBe(401);
    });

    it("any app's use counts, written at most once an hour", async () => {
      const admin = await withAdmin(app);
      await db.update(sessions).set({ lastActiveAt: sql`now() - interval '6 days'` });
      expect((await check(admin.cookie())).status).not.toBe("signed_out");
      expect(Date.now() - (await lastActive())).toBeLessThan(60_000);

      const halfHourAgo = new Date(Date.now() - 30 * 60_000);
      await db.update(sessions).set({ lastActiveAt: halfHourAgo });
      expect((await admin.get("/api/me")).status).toBe(200);
      expect(await lastActive()).toBe(halfHourAgo.getTime());
    });

    it("the daily pass removes only sessions that can't be used", async () => {
      await withAdmin(app);
      for (let i = 0; i < 2; i++)
        await browser(app).post("/api/public/sign-in", {
          email: ADMIN.email,
          password: ADMIN.password,
        });
      const ids = (await db.select({ id: sessions.id }).from(sessions)).map((r) => r.id);
      expect(ids).toHaveLength(3);
      await db
        .update(sessions)
        .set({ expiresAt: sql`now() - interval '1 second'` })
        .where(eq(sessions.id, ids[0] ?? ""));
      await db
        .update(sessions)
        .set({ lastActiveAt: sql`now() - interval '8 days'` })
        .where(eq(sessions.id, ids[1] ?? ""));
      expect(await pruneSessions()).toBe(2);
      expect((await db.select({ id: sessions.id }).from(sessions)).map((r) => r.id)).toEqual([
        ids[2],
      ]);
    });
  });

  it("sends people back only to registered apps", async () => {
    const target = async (url: string) =>
      (
        (await (
          await app.request(`/api/public/return-target?url=${encodeURIComponent(url)}`)
        ).json()) as { target: unknown }
      ).target;
    expect(await target("http://homework.arch.internal/week?d=1#top")).toEqual({
      key: "homework",
      url: "http://homework.arch.internal/week?d=1#top",
      name: "Homework",
    });
    for (const bad of [
      "http://evil.example",
      "https://homework.arch.internal/",
      "http://homework.arch.internal:8080/",
      "http://homework.arch.internal.evil.example/",
      "http://homework.arch.internal@evil.example/",
      "http://x:y@homework.arch.internal/",
      "//homework.arch.internal",
      "javascript:alert(1)",
      "http://grafana.arch.internal/",
      "",
    ])
      expect(await target(bad), bad).toBeNull();
  });

  it("takes changes only from the portal's own web address", async () => {
    await withAdmin(app);
    for (const origin of ["http://homenews.arch.internal", "null", null]) {
      const res = await browser(app, origin).post("/api/public/sign-in", ADMIN);
      expect(res.status, String(origin)).toBe(403);
    }
  });

  it("doesn't expose Better Auth's own routes", async () => {
    const admin = await withAdmin(app);
    for (const path of ["sign-up/email", "sign-in/email", "reset-password", "update-user"]) {
      const res = await admin.post(`/api/auth/${path}`, { ...ADMIN, email: "new@example.com" });
      expect(res.status, path).toBe(404);
    }
  });
});
