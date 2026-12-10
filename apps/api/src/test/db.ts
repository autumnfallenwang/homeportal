// Integration test helpers. Integration tests run only against TEST_DATABASE_URL (see vitest.config.ts).
import { sql } from "drizzle-orm";
import type { createApp } from "../app.js";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { accessDefaults, apps } from "../db/schema.js";

export const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

/** Empty every table, then register three apps: one with roles, one without, one link. */
export async function resetDb(): Promise<void> {
  await db.execute(
    sql`TRUNCATE sign_in_log, access, access_defaults, apps, sessions, accounts, verifications, users CASCADE`,
  );
  await db.insert(apps).values([
    {
      key: "homework",
      name: "Homework",
      url: "http://homework.arch.internal",
      roles: ["parent", "child"],
    },
    { key: "homenews", name: "News", url: "http://homenews.arch.internal" },
    { key: "grafana", name: "Grafana", url: "http://grafana.arch.internal", kind: "link" },
  ]);
  await db.insert(accessDefaults).values([
    { familyRole: "parent", appKey: "homework", role: "parent" },
    { familyRole: "kid", appKey: "homework", role: "child" },
  ]);
}

type App = ReturnType<typeof createApp>;

/** A browser on the portal's web app: keeps cookies, and sends Origin as browsers do. */
export function browser(app: App, origin: string | null = config.webUrl) {
  const jar = new Map<string, string>();
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  async function call(method: string, path: string, body?: unknown) {
    const res = await app.request(path, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(jar.size ? { cookie: cookie() } : {}),
        ...(origin ? { origin } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair = ""] = line.split(";");
      const at = pair.indexOf("=");
      if (/max-age=0/i.test(line)) jar.delete(pair.slice(0, at));
      else jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return res;
  }
  return {
    cookie,
    get: (path: string) => call("GET", path),
    post: (path: string, body: unknown = {}) => call("POST", path, body),
    put: (path: string, body: unknown) => call("PUT", path, body),
    patch: (path: string, body: unknown) => call("PATCH", path, body),
    delete: (path: string) => call("DELETE", path),
  };
}

export const ADMIN = { name: "Alex", email: "alex@example.com", password: "correct horse battery" };
export const KID_PASSWORD = "staple battery horse";

/** The portal as it is after first run: the admin's browser, signed in. */
export async function withAdmin(app: App) {
  const admin = browser(app);
  const res = await admin.post("/api/public/setup", ADMIN);
  if (res.status !== 200) throw new Error(`setup failed: ${res.status} ${await res.text()}`);
  return admin;
}

/** Adds a person through the API and signs them in from their password link. */
export async function addPerson(
  app: App,
  admin: ReturnType<typeof browser>,
  input: { name: string; email: string; familyRole: "parent" | "kid"; access?: unknown },
) {
  const { id } = (await (await admin.post("/api/admin/people", input)).json()) as { id: string };
  const token = await passwordToken(admin, id);
  const own = browser(app);
  const res = await own.post("/api/public/set-password", { token, password: KID_PASSWORD });
  if (res.status !== 200) throw new Error(`set-password failed: ${res.status}`);
  return { id, browser: own };
}

export async function passwordToken(admin: ReturnType<typeof browser>, id: string) {
  const res = await admin.post(`/api/admin/people/${id}/password-link`);
  const { url } = (await res.json()) as { url: string };
  return url.split("#")[1] ?? "";
}
