// People, access and the check the apps make, against Postgres, with the real @homeportal/client.
import { createPortalClient, type PortalEnv, portalAuth } from "@homeportal/client";
import type { AdminApp, Person } from "@homeportal/shared";
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { closeDb, db } from "./db/index.js";
import { access, confirmations, sessions } from "./db/schema.js";
import { addPerson, browser, hasTestDb, KID_PASSWORD, resetDb, withAdmin } from "./test/db.js";

type Browser = ReturnType<typeof browser>;

const SAM = {
  name: "Sam",
  email: "sam@example.com",
  access: [{ app: "homework", role: "child" }],
};

describe.skipIf(!hasTestDb)("access (integration)", () => {
  const app = createApp();
  let admin: Browser;
  beforeEach(async () => {
    await resetDb();
    admin = await withAdmin(app);
  });
  afterAll(closeDb);

  const toPortal = ((url: string, init: RequestInit) =>
    app.request(url.replace("http://portal", ""), init)) as unknown as typeof fetch;

  /** A home app using the shared package, remembering nothing so each test sees the current answer. */
  const homeApp = (key: string) =>
    new Hono<PortalEnv>()
      .use(portalAuth({ app: key, apiUrl: "http://portal", fetch: toPortal, rememberMs: 0 }))
      .get("/", (c) => c.json(c.get("person")));
  const open = (key: string, who: Browser) =>
    homeApp(key).request("/", { headers: { cookie: who.cookie() } });

  it("opens the apps a person is given, and no others", async () => {
    const sam = await addPerson(app, admin, SAM);
    const homework = await open("homework", sam.browser);
    expect(homework.status).toBe(200);
    expect(await homework.json()).toEqual({
      id: sam.id,
      name: "Sam",
      email: "sam@example.com",
      role: "child",
    });
    expect((await open("homenews", sam.browser)).status).toBe(403);
    const home = (await (await sam.browser.get("/api/home")).json()) as {
      apps: AdminApp[];
      links: AdminApp[];
    };
    expect(home.apps.map((a) => a.key)).toEqual(["homework"]);
    expect(home.links).toEqual([]);
  });

  it("being a portal admin opens no app by itself, only the admin links", async () => {
    expect((await open("homenews", admin)).status).toBe(403);
    const home = (await (await admin.get("/api/home")).json()) as { links: AdminApp[] };
    expect(home.links.map((a) => a.key)).toEqual(["grafana"]);
  });

  it("follows every change at the next question", async () => {
    const sam = await addPerson(app, admin, SAM);
    const set = (list: unknown) =>
      admin.put(`/api/admin/people/${sam.id}/access`, { access: list });
    await set([{ app: "homenews", role: null }]);
    expect((await open("homework", sam.browser)).status).toBe(403);
    expect((await open("homenews", sam.browser)).status).toBe(200);
    await set([]);
    expect((await open("homenews", sam.browser)).status).toBe(403);
    await set([{ app: "homework", role: "parent" }]);
    await admin.patch(`/api/admin/people/${sam.id}`, { name: "Samuel" });
    expect(await (await open("homework", sam.browser)).json()).toMatchObject({
      role: "parent",
      name: "Samuel",
    });
  });

  it("refuses a paused person, an expired session, a made-up cookie and an unknown app", async () => {
    const sam = await addPerson(app, admin, SAM);
    const cookie = { headers: { cookie: sam.browser.cookie() } };
    expect((await homeApp("homejobboard").request("/", cookie)).status).toBe(503);
    expect((await homeApp("grafana").request("/", cookie)).status).toBe(503);

    const forged = sam.browser.cookie().replace(/.{6}$/, "AAAAAA");
    for (const bad of [forged, "homeportal.session_token=x", "homeportal.session_token=%E0%A4%A"])
      expect(
        (await homeApp("homework").request("/", { headers: { cookie: bad } })).status,
        bad,
      ).toBe(401);

    const [session] = await db.select().from(sessions).where(eq(sessions.userId, sam.id));
    await admin.patch(`/api/admin/people/${sam.id}`, { status: "paused" });
    // Even if a session had survived the pause.
    await db.insert(sessions).values(session!);
    expect((await homeApp("homework").request("/", cookie)).status).toBe(401);

    await admin.patch(`/api/admin/people/${sam.id}`, { status: "active" });
    expect((await homeApp("homework").request("/", cookie)).status).toBe(200);
    await db.update(sessions).set({ expiresAt: sql`now() - interval '1 second'` });
    expect((await homeApp("homework").request("/", cookie)).status).toBe(401);
  });

  it("a role the app doesn't offer is no access", async () => {
    const sam = await addPerson(app, admin, SAM);
    for (const role of ["owner", "", null]) {
      await db.update(access).set({ role }).where(eq(access.userId, sam.id));
      expect((await open("homework", sam.browser)).status, String(role)).toBe(403);
    }
  });

  it("gives the family list only for the app's own secret", async () => {
    const sam = await addPerson(app, admin, SAM);
    const people = (await (await admin.get("/api/admin/people")).json()) as Person[];
    const alex = people.find((p) => p.name === "Alex")!;
    await admin.put(`/api/admin/people/${alex.id}/access`, {
      access: [{ app: "homework", role: "parent" }],
    });
    const family = (secret: string) =>
      createPortalClient({
        app: "homework",
        apiUrl: "http://portal",
        fetch: toPortal,
        secret,
      }).family();
    const make = async () =>
      ((await (await admin.post("/api/admin/apps/homework/secret")).json()) as { secret: string })
        .secret;
    const first = await make();
    await admin.patch(`/api/admin/people/${sam.id}`, { status: "paused" });
    expect((await family(first)).map((p) => [p.name, p.role, p.active])).toEqual([
      ["Alex", "parent", true],
      ["Sam", "child", false],
    ]);
    const second = await make();
    await expect(family(first)).rejects.toThrow("401");
    await expect(family(`${second.slice(0, -1)}_`)).rejects.toThrow("401");
    await expect(family("null")).rejects.toThrow("401");
    expect(await family(second)).toHaveLength(2);
    const apps = (await (await admin.get("/api/admin/apps")).json()) as AdminApp[];
    expect(apps.find((a) => a.key === "homework")?.hasSecret).toBe(true);
    expect(JSON.stringify(apps)).not.toMatch(/hps_|secretHash/);
  });

  it("lists only the secret's own app, whichever app the caller says it is", async () => {
    await addPerson(app, admin, SAM);
    await addPerson(app, admin, {
      name: "Jo",
      email: "jo@example.com",
      access: [{ app: "homenews", role: null }],
    });
    const secretFor = async (key: string) =>
      ((await (await admin.post(`/api/admin/apps/${key}/secret`)).json()) as { secret: string })
        .secret;
    const news = await secretFor("homenews");
    const homework = await secretFor("homework");
    const familyOf = (secret: string, claims: string) =>
      createPortalClient({
        app: claims,
        apiUrl: "http://portal",
        fetch: toPortal,
        secret,
      }).family();

    // The secret alone decides the app: naming another app gets the secret's own list, never the other's.
    expect((await familyOf(news, "homework")).map((p) => p.name)).toEqual(["Jo"]);
    expect((await familyOf(homework, "homenews")).map((p) => p.name)).toEqual(["Sam"]);
    // Making one app's secret leaves the other's working.
    expect((await familyOf(news, "homenews")).map((p) => p.name)).toEqual(["Jo"]);
    // A link has no people, so it can't have a secret.
    expect((await admin.post("/api/admin/apps/grafana/secret")).status).toBe(404);
  });

  it("keeps the admin screens to portal admins", async () => {
    const jo = await addPerson(app, admin, { name: "Jo", email: "jo@example.com" });
    for (const path of ["people", "apps", "sign-ins"]) {
      expect((await jo.browser.get(`/api/admin/${path}`)).status, path).toBe(403);
      expect((await app.request(`/api/admin/${path}`)).status, path).toBe(401);
      expect((await admin.get(`/api/admin/${path}`)).status, path).toBe(200);
    }
    const promote = (who: Browser) => who.patch(`/api/admin/people/${jo.id}`, { isAdmin: true });
    expect((await promote(jo.browser)).status).toBe(403);
    expect((await promote(admin)).status).toBe(200);
    expect((await jo.browser.get("/api/admin/people")).status).toBe(200);
  });

  it("always keeps one active admin", async () => {
    const people = (await (await admin.get("/api/admin/people")).json()) as Person[];
    const alex = people[0]!.id;
    expect((await admin.patch(`/api/admin/people/${alex}`, { isAdmin: false })).status).toBe(409);
    expect((await admin.patch(`/api/admin/people/${alex}`, { status: "paused" })).status).toBe(409);
    const jo = await addPerson(app, admin, { name: "Jo", email: "jo@example.com", isAdmin: true });
    // Both at once: one of them has to fail.
    const both = await Promise.all([
      admin.patch(`/api/admin/people/${alex}`, { isAdmin: false }),
      admin.patch(`/api/admin/people/${jo.id}`, { isAdmin: false }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("refuses access that doesn't fit the app, and an email in use", async () => {
    const add = (list: unknown) => admin.post("/api/admin/people", { ...SAM, access: list });
    for (const bad of [
      [{ app: "homework", role: null }],
      [{ app: "homework", role: "owner" }],
      [{ app: "homenews", role: "parent" }],
      [{ app: "grafana", role: null }],
      [{ app: "nothing", role: null }],
    ])
      expect((await add(bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await add([])).status).toBe(201);
    expect((await add([])).status).toBe(409);
    expect((await admin.patch("/api/admin/people/not-an-id", { name: "X" })).status).toBe(404);
  });

  it("adds a person with nothing open and no admin, unless given", async () => {
    const kim = await addPerson(app, admin, { name: "Kim", email: "kim@example.com" });
    const jo = await addPerson(app, admin, {
      name: "Jo",
      email: "jo@example.com",
      access: [{ app: "homenews", role: null }],
      isAdmin: true,
    });
    const people = (await (await admin.get("/api/admin/people")).json()) as Person[];
    const of = (id: string) => people.find((p) => p.id === id);
    expect(of(kim.id)).toMatchObject({ access: [], isAdmin: false });
    expect(of(jo.id)).toMatchObject({ access: [{ app: "homenews", role: null }], isAdmin: true });
    for (const key of ["homework", "homenews"])
      expect((await open(key, kim.browser)).status, key).toBe(403);
    expect((await open("homenews", jo.browser)).status).toBe(200);
    expect((await jo.browser.get("/api/admin/people")).status).toBe(200);
  });

  it("registers, changes and removes apps without leaving odd roles behind", async () => {
    const add = () =>
      admin.post("/api/admin/apps", { key: "homebooks", name: "Books", url: "http://books.x" });
    expect((await add()).status).toBe(201);
    expect((await add()).status).toBe(409);
    // Closed until someone is given access.
    expect((await open("homebooks", admin)).status).toBe(403);

    await addPerson(app, admin, SAM);
    const patch = (body: unknown) => admin.patch("/api/admin/apps/homework", body);
    expect((await patch({ roles: ["parent"] })).status).toBe(409);
    expect((await patch({ roles: [] })).status).toBe(409);
    expect((await patch({ kind: "link" })).status).toBe(409);
    expect((await patch({ roles: ["parent", "child", "guest"] })).status).toBe(200);
    expect((await patch({ url: "javascript:alert(1)" })).status).toBe(400);

    expect((await admin.delete("/api/admin/apps/homework")).status).toBe(204);
    expect((await admin.delete("/api/admin/apps/homework")).status).toBe(404);
    expect(await db.select().from(access)).toHaveLength(0);
  });

  it("logs every sign-in attempt for the admin", async () => {
    const jar = await addPerson(app, admin, SAM);
    expect(jar.id).toBeTruthy();
    const list = (await (await admin.get("/api/admin/sign-ins")).json()) as Array<{
      personName: string;
      result: string;
    }>;
    expect(list.map((e) => [e.personName, e.result])).toEqual([
      ["Sam", "ok"],
      ["Alex", "ok"],
    ]);
  });

  it("filters the sign-in log by person and by failure", async () => {
    const sam = await addPerson(app, admin, SAM);
    const someone = browser(app);
    await someone.post("/api/public/sign-in", { email: SAM.email, password: "not it at all" });
    await someone.post("/api/public/sign-in", {
      email: "nobody@example.com",
      password: "guessing",
    });
    // Paused: the right password, refused.
    await admin.patch(`/api/admin/people/${sam.id}`, { status: "paused" });
    await someone.post("/api/public/sign-in", { email: SAM.email, password: KID_PASSWORD });
    type Entry = { personId: string | null; personName: string | null; result: string };
    const list = async (query: string) =>
      (await (await admin.get(`/api/admin/sign-ins${query}`)).json()) as Entry[];

    const all = await list("");
    expect(all.map((e) => [e.personName, e.result])).toEqual([
      ["Sam", "paused"],
      [null, "wrong"],
      ["Sam", "wrong"],
      ["Sam", "ok"],
      ["Alex", "ok"],
    ]);
    expect(all[0]?.personId).toBe(sam.id);
    expect(all[1]?.personId).toBe(null);

    expect((await list(`?person=${sam.id}`)).map((e) => e.result)).toEqual([
      "paused",
      "wrong",
      "ok",
    ]);
    expect((await list("?failed=1")).map((e) => [e.personName, e.result])).toEqual([
      ["Sam", "paused"],
      [null, "wrong"],
      ["Sam", "wrong"],
    ]);
    expect((await list(`?person=${sam.id}&failed=1`)).map((e) => e.result)).toEqual([
      "paused",
      "wrong",
    ]);
    for (const bad of ["?person=1;drop", "?failed=yes", "?person="])
      expect((await admin.get(`/api/admin/sign-ins${bad}`)).status).toBe(400);
  });

  describe("asking for the password again (ADR 0013)", () => {
    const strict = createPortalClient({
      app: "homework",
      apiUrl: "http://portal",
      fetch: toPortal,
      rememberMs: 0,
      confirmAfterIdleMinutes: 15,
    });
    const asks = (who: Browser) =>
      new Hono<PortalEnv>()
        .use(portalAuth({ app: "homework", client: strict }))
        .get("/", (c) => c.json(c.get("person")))
        .request("/", { headers: { cookie: who.cookie() } });
    const idleFor = (minutes: number) =>
      db.update(confirmations).set({ lastUsedAt: sql`now() - make_interval(mins => ${minutes})` });
    const signedInAgo = (minutes: number) =>
      db.update(sessions).set({ createdAt: sql`now() - make_interval(mins => ${minutes})` });

    it("counts signing in as giving it, then asks after 15 minutes unused", async () => {
      const sam = await addPerson(app, admin, SAM);
      expect((await asks(sam.browser)).status).toBe(200);
      await idleFor(14);
      expect((await asks(sam.browser)).status).toBe(200);
      // Using it moved the clock on.
      await signedInAgo(60);
      expect((await asks(sam.browser)).status).toBe(200);
      await idleFor(16);
      const res = await asks(sam.browser);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        error: "confirm_needed",
        confirmUrl: "http://homeportal.arch.internal/confirm",
      });
      // An app that doesn't ask is answered as before.
      expect((await open("homework", sam.browser)).status).toBe(200);
    });

    it("asks a session signed in long ago that hasn't given it for this app", async () => {
      const sam = await addPerson(app, admin, SAM);
      await signedInAgo(16);
      expect((await asks(sam.browser)).status).toBe(403);
    });

    it("opens again with the right password, never a wrong one, and logs both for the app", async () => {
      const sam = await addPerson(app, admin, SAM);
      await signedInAgo(60);
      const confirm = (password: string, key = "homework") =>
        sam.browser.post("/api/confirm", { app: key, password });
      expect((await confirm("not it")).status).toBe(400);
      expect((await asks(sam.browser)).status).toBe(403);
      expect((await confirm(KID_PASSWORD)).status).toBe(200);
      expect((await asks(sam.browser)).status).toBe(200);
      // Only for an app the person can open, and only from the portal's own page.
      expect((await confirm(KID_PASSWORD, "homenews")).status).toBe(403);
      const elsewhere = await app.request("/api/confirm", {
        method: "POST",
        headers: {
          cookie: sam.browser.cookie(),
          origin: "http://homework.arch.internal",
          "content-type": "application/json",
        },
        body: JSON.stringify({ app: "homework", password: KID_PASSWORD }),
      });
      expect(elsewhere.status).toBe(403);

      const list = (await (await admin.get("/api/admin/sign-ins")).json()) as Array<{
        personName: string;
        result: string;
        forApp: string | null;
      }>;
      expect(list.slice(0, 3).map((e) => [e.personName, e.result, e.forApp])).toEqual([
        ["Sam", "ok", "Homework"],
        ["Sam", "wrong", "Homework"],
        ["Sam", "ok", null],
      ]);
    });

    it("counts wrong passwords toward the same limit as signing in", async () => {
      const sam = await addPerson(app, admin, SAM);
      for (let i = 0; i < 10; i++)
        await sam.browser.post("/api/confirm", { app: "homework", password: "guess" });
      const res = await sam.browser.post("/api/confirm", {
        app: "homework",
        password: KID_PASSWORD,
      });
      expect(res.status).toBe(429);
    });

    it("Lock asks again at once, even right after signing in, and signing out clears it", async () => {
      const sam = await addPerson(app, admin, SAM);
      expect((await asks(sam.browser)).status).toBe(200);
      await strict.lock(sam.browser.cookie());
      expect((await asks(sam.browser)).status).toBe(403);
      expect(
        (await sam.browser.post("/api/confirm", { app: "homework", password: KID_PASSWORD }))
          .status,
      ).toBe(200);
      expect((await asks(sam.browser)).status).toBe(200);
      // Locking an app that isn't registered, or when signed out, does nothing.
      await createPortalClient({
        app: "homejobboard",
        apiUrl: "http://portal",
        fetch: toPortal,
      }).lock(sam.browser.cookie());
      await sam.browser.post("/api/sign-out");
      expect(await db.select().from(confirmations)).toHaveLength(0);
    });
  });
});
