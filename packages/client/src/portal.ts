// Asking the portal, without any web framework.

import { createHash } from "node:crypto";

/** Inside the cluster. The portal's Ingress doesn't route these calls. */
const DEFAULT_API_URL = "http://homeportal-api.homeportal.svc.cluster.local";
const DEFAULT_WEB_URL = "http://homeportal.arch.internal";

/** The portal's session cookie; the second name is the one browsers get over HTTPS. */
const SESSION_COOKIES = ["homeportal.session_token", "__Secure-homeportal.session_token"];

export interface PortalPerson {
  /** The portal's ID for this person. It never changes: keep it in the app's member table. */
  id: string;
  name: string;
  email: string;
  /** One of the roles the app offers, or null when the app has no roles. */
  role: string | null;
}

export interface FamilyMember extends PortalPerson {
  /** False for a paused person: they can't open the app, but their data still needs a name. */
  active: boolean;
}

export type CheckResult =
  | { status: "ok"; person: PortalPerson; appOrigin: string }
  | { status: "no_access" }
  | { status: "signed_out" }
  /** Only with `confirmAfterIdleMinutes`: the password must be given again on the portal's page first. */
  | { status: "confirm_needed" };

/** The portal didn't answer, or not in a way we understand. Never a reason to let someone in. */
export class PortalUnavailable extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PortalUnavailable";
  }
}

export interface PortalClientOptions {
  /** The app's key in the portal, e.g. `homework`. */
  app: string;
  /** The portal's API. Default: `HOMEPORTAL_API_URL`, or its address inside the cluster. */
  apiUrl?: string;
  /** Where people sign in. Default: `HOMEPORTAL_URL`, or http://homeportal.arch.internal. */
  webUrl?: string;
  /** For `family()` only. Default: `HOMEPORTAL_APP_SECRET`. */
  secret?: string;
  /** How long a yes is remembered, at most 60 seconds (ADR 0004). A no is never remembered. */
  rememberMs?: number;
  /**
   * Ask for the password again when this app hasn't been used for this many minutes, on top of the portal's own
   * sign-in (the portal's ADR 0013). Signing in counts as giving it. Unset: never asked again.
   */
  confirmAfterIdleMinutes?: number;
  timeoutMs?: number;
  /** For tests. */
  fetch?: typeof fetch;
}

export interface PortalClient {
  /** The portal's web address, without a trailing slash. */
  readonly webUrl: string;
  /** Who is behind this request's `Cookie` header, and may they use this app? Throws `PortalUnavailable`. */
  check(cookieHeader: string | null | undefined): Promise<CheckResult>;
  /**
   * With `confirmAfterIdleMinutes`: the next check for this session asks for the password again, at once. The
   * remembered yes is forgotten too. Throws `PortalUnavailable`.
   */
  lock(cookieHeader: string | null | undefined): Promise<void>;
  /** Everyone with access to this app, for background jobs and pickers. Throws `PortalUnavailable`. */
  family(): Promise<FamilyMember[]>;
}

const MAX_REMEMBER_MS = 60_000;
const MAX_REMEMBERED = 1_000;

/** Only the portal's own cookie is passed on, never the app's other cookies. */
function portalCookie(header: string | null | undefined): string | null {
  const found = (header ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => SESSION_COOKIES.includes(part.slice(0, part.indexOf("="))));
  return found.length > 0 ? found.join("; ") : null;
}

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isRole = (value: unknown): value is string | null => value === null || isText(value);

/** A yes counts only when all of it is there. */
function readCheck(body: unknown): CheckResult {
  const b = body as {
    status?: unknown;
    person?: { id?: unknown; name?: unknown; email?: unknown };
    role?: unknown;
    appUrl?: unknown;
  } | null;
  if (b?.status === "signed_out" || b?.status === "no_access" || b?.status === "confirm_needed")
    return { status: b.status };
  const p = b?.person;
  if (
    b?.status === "ok" &&
    isText(p?.id) &&
    isText(p.name) &&
    isText(p.email) &&
    isRole(b.role) &&
    isText(b.appUrl)
  )
    return {
      status: "ok",
      person: { id: p.id, name: p.name, email: p.email, role: b.role },
      appOrigin: new URL(b.appUrl).origin,
    };
  throw new PortalUnavailable("the portal's answer wasn't understood");
}

export function createPortalClient(options: PortalClientOptions): PortalClient {
  const { app } = options;
  const apiUrl = (options.apiUrl ?? process.env.HOMEPORTAL_API_URL ?? DEFAULT_API_URL).replace(
    /\/+$/,
    "",
  );
  const webUrl = (options.webUrl ?? process.env.HOMEPORTAL_URL ?? DEFAULT_WEB_URL).replace(
    /\/+$/,
    "",
  );
  const rememberMs = Math.min(options.rememberMs ?? MAX_REMEMBER_MS, MAX_REMEMBER_MS);
  const timeoutMs = options.timeoutMs ?? 5_000;
  const send = options.fetch ?? fetch;
  const { confirmAfterIdleMinutes } = options;

  const remembered = new Map<string, { until: number; result: CheckResult }>();
  const asking = new Map<string, Promise<CheckResult>>();
  /** Counts locks, so a yes asked for before a lock isn't remembered after it. */
  let locks = 0;

  /** Keyed by a hash, so sessions don't sit in the app's memory as they are. */
  const keyOf = (cookie: string) => createHash("sha256").update(cookie).digest("base64");

  async function call(path: string, init: RequestInit): Promise<unknown> {
    let res: Response;
    try {
      res = await send(`${apiUrl}${path}`, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return await res.json();
    } catch (cause) {
      throw new PortalUnavailable("the portal didn't answer", { cause });
    }
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new PortalUnavailable(
      `the portal answered ${res.status}${isText(body?.error) ? `: ${body.error}` : ""}`,
    );
  }

  async function ask(cookie: string, key: string): Promise<CheckResult> {
    // Counted from before the question, so an answer is never older than rememberMs.
    const until = Date.now() + rememberMs;
    const locksBefore = locks;
    const result = readCheck(
      await call("/internal/check", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ app, confirmAfterIdleMinutes }),
      }),
    );
    if (result.status === "ok" && rememberMs > 0 && locks === locksBefore) {
      // A Map keeps insertion order, so the first key is the oldest.
      const oldest = remembered.keys().next().value;
      if (remembered.size >= MAX_REMEMBERED && oldest !== undefined) remembered.delete(oldest);
      remembered.delete(key);
      remembered.set(key, { until, result });
    }
    return result;
  }

  return {
    webUrl,

    async check(cookieHeader) {
      const cookie = portalCookie(cookieHeader);
      if (!cookie) return { status: "signed_out" };
      const key = keyOf(cookie);
      const known = remembered.get(key);
      if (known && known.until > Date.now()) return known.result;
      remembered.delete(key);
      // A page that loads ten things at once asks the portal once.
      const running = asking.get(key);
      if (running) return running;
      const question = ask(cookie, key).finally(() => asking.delete(key));
      asking.set(key, question);
      return question;
    },

    async lock(cookieHeader) {
      const cookie = portalCookie(cookieHeader);
      if (!cookie) return;
      locks++;
      remembered.delete(keyOf(cookie));
      await call("/internal/lock", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ app }),
      });
    },

    async family() {
      const secret = options.secret ?? process.env.HOMEPORTAL_APP_SECRET;
      if (!secret) throw new PortalUnavailable("HOMEPORTAL_APP_SECRET isn't set");
      const body = (await call("/internal/family", {
        headers: { authorization: `Bearer ${secret}` },
      })) as { people?: unknown } | null;
      if (!Array.isArray(body?.people))
        throw new PortalUnavailable("the portal's answer wasn't understood");
      return body.people as FamilyMember[];
    },
  };
}
