import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPortalClient, type PortalEnv, portalAuth, requireRole } from "./index.js";

const COOKIE = "homeportal.session_token=abc.def";
const OK = {
  status: "ok",
  person: { id: "p1", name: "Sam", email: "sam@example.com" },
  role: "child",
  appUrl: "http://homework.arch.internal",
};

/** A portal that gives these answers in turn, then repeats the last one. */
function portal(...answers: Array<{ status?: number; body: unknown } | Error>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fake = (async (url: string, init: RequestInit) => {
    const answer = answers[Math.min(calls.length, answers.length - 1)];
    calls.push({ url, init });
    if (answer instanceof Error) throw answer;
    return Response.json(answer?.body, { status: answer?.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fetch: fake, calls };
}

const sentHeader = (p: ReturnType<typeof portal>, name: string) =>
  new Headers(p.calls[0]?.init.headers).get(name);

function app(fake: typeof fetch, extra: Partial<Parameters<typeof portalAuth>[0]> = {}) {
  const a = new Hono<PortalEnv>();
  a.use("*", portalAuth({ app: "homework", apiUrl: "http://portal", fetch: fake, ...extra }));
  a.get("/me", (c) => c.json(c.get("person")));
  a.post("/change", (c) => c.json({ changed: true }));
  a.get("/parents", requireRole("parent"), (c) => c.json({ secret: true }));
  a.get("/health", (c) => c.json({ ok: true }));
  return a;
}

const as = (headers: Record<string, string> = {}) => ({ headers: { cookie: COOKIE, ...headers } });

afterEach(() => {
  vi.useRealTimers();
});

describe("portalAuth", () => {
  it("lets a person with access through, and says who they are", async () => {
    const p = portal({ body: OK });
    const res = await app(p.fetch).request("/me", as());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...OK.person, role: "child" });
    expect(p.calls[0]?.url).toBe("http://portal/internal/check");
    expect(p.calls[0]?.init.body).toBe('{"app":"homework"}');
  });

  it("passes on only the portal's cookie", async () => {
    const p = portal({ body: OK });
    await app(p.fetch).request("/me", {
      headers: { cookie: `better-auth.session_token=old; ${COOKIE}; theme=dark` },
    });
    expect(sentHeader(p, "cookie")).toBe(COOKIE);
  });

  it("without the portal's cookie, answers 401 and doesn't ask", async () => {
    const p = portal({ body: OK });
    const res = await app(p.fetch, { webUrl: "http://home/" }).request("/me", {
      headers: { cookie: "better-auth.session_token=x; xhomeportal.session_token=y" },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "signed_out", signInUrl: "http://home/sign-in" });
    expect(p.calls).toHaveLength(0);
  });

  it("answers 401 for an expired session and 403 without access", async () => {
    const expired = portal({ body: { status: "signed_out" } });
    expect((await app(expired.fetch).request("/me", as())).status).toBe(401);
    const closed = await app(portal({ body: { status: "no_access" } }).fetch).request("/me", as());
    expect(closed.status).toBe(403);
    expect(await closed.json()).toMatchObject({ error: "no_access" });
  });

  it.each([
    ["the portal is down", new Error("ECONNREFUSED")],
    ["the portal fails", { status: 500, body: OK }],
    ["the app isn't registered", { status: 404, body: { error: "unknown" } }],
    ["the answer is empty", { body: null }],
    ["the answer has no person", { body: { ...OK, person: undefined } }],
    ["the answer has no role field", { body: { ...OK, role: undefined } }],
    ["the status is unknown", { body: { ...OK, status: "yes" } }],
    ["the app's address is broken", { body: { ...OK, appUrl: "nonsense" } }],
  ])("refuses with 503 when %s", async (_, answer) => {
    const onUnavailable = vi.fn();
    const res = await app(portal(answer).fetch, { onUnavailable }).request("/me", as());
    expect(res.status).toBe(503);
    expect(onUnavailable).toHaveBeenCalledOnce();
  });

  it("takes changes only from the app's own web address", async () => {
    const a = app(portal({ body: OK }).fetch);
    const change = (headers: Record<string, string>) =>
      a.request("/change", { method: "POST", ...as(headers) });
    expect((await change({ origin: "http://homework.arch.internal" })).status).toBe(200);
    expect((await change({})).status).toBe(200);
    for (const origin of [
      "http://homenews.arch.internal",
      "https://homework.arch.internal",
      "null",
    ])
      expect((await change({ origin })).status, origin).toBe(403);
    // Reading is fine: CORS already decides which pages can see the answer.
    expect((await a.request("/me", as({ origin: "http://homenews.arch.internal" }))).status).toBe(
      200,
    );
  });

  it("uses the given origins instead, for local development", async () => {
    const a = app(portal({ body: OK }).fetch, { origins: ["http://localhost:3000"] });
    const change = (origin: string) => a.request("/change", { method: "POST", ...as({ origin }) });
    expect((await change("http://localhost:3000")).status).toBe(200);
    expect((await change("http://homework.arch.internal")).status).toBe(403);
  });

  it("leaves public routes open, and only those", async () => {
    const a = app(portal(new Error("down")).fetch, { isPublic: (path) => path === "/health" });
    expect((await a.request("/health")).status).toBe(200);
    expect((await a.request("/me")).status).toBe(401);
  });

  it("requireRole lets only the named roles through", async () => {
    expect((await app(portal({ body: OK }).fetch).request("/parents", as())).status).toBe(403);
    const noRole = portal({ body: { ...OK, role: null } });
    expect((await app(noRole.fetch).request("/parents", as())).status).toBe(403);
    const parent = portal({ body: { ...OK, role: "parent" } });
    expect((await app(parent.fetch).request("/parents", as())).status).toBe(200);
  });
});

describe("what is remembered", () => {
  const make = (fake: typeof fetch, rememberMs?: number) =>
    createPortalClient({
      app: "homework",
      apiUrl: "http://portal",
      fetch: fake,
      ...(rememberMs !== undefined ? { rememberMs } : {}),
    });

  it("a yes for a minute, per session", async () => {
    vi.useFakeTimers();
    const p = portal({ body: OK });
    const client = make(p.fetch);
    await client.check(COOKIE);
    await client.check(COOKIE);
    expect(p.calls).toHaveLength(1);
    await client.check("homeportal.session_token=someone-else");
    expect(p.calls).toHaveLength(2);
    vi.advanceTimersByTime(60_001);
    await client.check(COOKIE);
    expect(p.calls).toHaveLength(3);
  });

  it("never longer than a minute, whatever the app asks for", async () => {
    vi.useFakeTimers();
    const p = portal({ body: OK }, { body: { status: "no_access" } });
    const client = make(p.fetch, 3_600_000);
    await client.check(COOKIE);
    vi.advanceTimersByTime(60_001);
    expect((await client.check(COOKIE)).status).toBe("no_access");
  });

  it("never a no or a failure, so new access works at once", async () => {
    const p = portal({ body: { status: "no_access" } }, new Error("down"), { body: OK });
    const client = make(p.fetch);
    expect((await client.check(COOKIE)).status).toBe("no_access");
    await expect(client.check(COOKIE)).rejects.toThrow("didn't answer");
    expect((await client.check(COOKIE)).status).toBe("ok");
  });

  it("asks once for requests that arrive together", async () => {
    const p = portal({ body: OK });
    const client = make(p.fetch);
    await Promise.all(Array.from({ length: 10 }, () => client.check(COOKIE)));
    expect(p.calls).toHaveLength(1);
  });
});

describe("asking for the password again", () => {
  it("says so in the check, and answers 403 confirm_needed with the portal's page", async () => {
    const p = portal({ body: { status: "confirm_needed" } });
    const res = await app(p.fetch, { confirmAfterIdleMinutes: 15 }).request("/me", as());
    expect(p.calls[0]?.init.body).toBe('{"app":"homework","confirmAfterIdleMinutes":15}');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "confirm_needed",
      confirmUrl: "http://homeportal.arch.internal/confirm",
    });
  });

  it("lock forgets the remembered yes and tells the portal, with the session's cookie", async () => {
    const p = portal({ body: OK }, { body: { ok: true } }, { body: { status: "confirm_needed" } });
    const client = createPortalClient({
      app: "homework",
      apiUrl: "http://portal",
      fetch: p.fetch,
      confirmAfterIdleMinutes: 15,
    });
    expect((await client.check(COOKIE)).status).toBe("ok");
    await client.lock(`theme=dark; ${COOKIE}`);
    expect(p.calls[1]?.url).toBe("http://portal/internal/lock");
    expect(new Headers(p.calls[1]?.init.headers).get("cookie")).toBe(COOKIE);
    expect(p.calls[1]?.init.body).toBe('{"app":"homework"}');
    expect((await client.check(COOKIE)).status).toBe("confirm_needed");
    expect(p.calls).toHaveLength(3);
  });

  it("a yes asked for before a lock isn't remembered after it", async () => {
    let answer: (value: Response) => void = () => {};
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      if (url.endsWith("/lock")) return Response.json({ ok: true });
      if (calls.length === 1) return new Promise<Response>((resolve) => (answer = resolve));
      return Response.json({ status: "confirm_needed" });
    }) as unknown as typeof fetch;
    const client = createPortalClient({ app: "homework", apiUrl: "http://portal", fetch: fake });
    const before = client.check(COOKIE);
    await client.lock(COOKIE);
    answer(Response.json(OK));
    expect((await before).status).toBe("ok");
    expect((await client.check(COOKIE)).status).toBe("confirm_needed");
  });

  it("lock without the portal's cookie does nothing", async () => {
    const p = portal({ body: { ok: true } });
    await createPortalClient({ app: "homework", apiUrl: "http://portal", fetch: p.fetch }).lock(
      "theme=dark",
    );
    expect(p.calls).toHaveLength(0);
  });
});

describe("family", () => {
  it("sends the app's secret, and needs one", async () => {
    const p = portal({ body: { people: [{ id: "p1" }] } });
    const base = { app: "homecal", apiUrl: "http://portal", fetch: p.fetch };
    expect(await createPortalClient({ ...base, secret: "hps_x" }).family()).toEqual([{ id: "p1" }]);
    expect(sentHeader(p, "authorization")).toBe("Bearer hps_x");
    await expect(createPortalClient(base).family()).rejects.toThrow("HOMEPORTAL_APP_SECRET");
  });
});
