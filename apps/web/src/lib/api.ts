// HTTP client for the portal's API. Every call sends the session cookie.

import type {
  AccessEntry,
  AdminApp,
  ChangePasswordInput,
  ConfirmInput,
  CreateAppInput,
  CreatePersonInput,
  HomeResponse,
  Me,
  PasswordLink,
  Person,
  ReturnTarget,
  SetPasswordInput,
  SetupInput,
  SignInEntry,
  SignInInput,
  UpdateAppInput,
  UpdatePersonInput,
} from "@homeportal/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(
    /** 0: the API didn't answer. */
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      ...(body !== undefined
        ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
        : {}),
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Can't reach the portal. Try again in a moment.");
  }
  if (res.status === 204) return undefined as T;
  const parsed = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new ApiError(res.status, parsed?.error ?? `Request failed (${res.status}).`);
  return parsed as T;
}

const get = <T>(path: string) => request<T>("GET", path);
const post = <T>(path: string, body: unknown = {}) => request<T>("POST", path, body);

export const api = {
  setupState: () => get<{ needsAdmin: boolean }>("/public/setup-state"),
  setup: (input: SetupInput) => post("/public/setup", input),
  signIn: (input: SignInInput) => post("/public/sign-in", input),
  /** `appSignOuts`: the own sign-out addresses of the apps to sign out of too (lib/sign-out.ts). */
  signOut: () => post<{ ok: true; appSignOuts?: string[] }>("/sign-out"),
  /** The page to go back to after sign-in, or null when it isn't one of our apps. */
  returnTarget: async (url: string) =>
    (
      await get<{ target: ReturnTarget | null }>(
        `/public/return-target?url=${encodeURIComponent(url)}`,
      )
    ).target,
  passwordLink: (token: string) =>
    post<{ name: string; email: string }>("/public/password-link", { token }),
  setPassword: (input: SetPasswordInput) => post("/public/set-password", input),

  /** Who is signed in, or null. */
  me: async () => {
    try {
      return await get<Me>("/me");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  },
  changePassword: (input: ChangePasswordInput) => post("/me/password", input),
  /** The password again, for an app that asks for it (ADR 0013). */
  confirm: (input: ConfirmInput) => post("/confirm", input),
  home: () => get<HomeResponse>("/home"),

  people: () => get<Person[]>("/admin/people"),
  addPerson: (input: CreatePersonInput) => post<Person>("/admin/people", input),
  updatePerson: (id: string, patch: UpdatePersonInput) =>
    request<Person>("PATCH", `/admin/people/${id}`, patch),
  setAccess: (id: string, access: AccessEntry[]) =>
    request<Person>("PUT", `/admin/people/${id}/access`, { access }),
  createPasswordLink: (id: string) => post<PasswordLink>(`/admin/people/${id}/password-link`),

  apps: () => get<AdminApp[]>("/admin/apps"),
  addApp: (input: CreateAppInput) => post<AdminApp>("/admin/apps", input),
  updateApp: (key: string, patch: UpdateAppInput) =>
    request<AdminApp>("PATCH", `/admin/apps/${key}`, patch),
  removeApp: (key: string) => request<void>("DELETE", `/admin/apps/${key}`),
  createAppSecret: (key: string) => post<{ secret: string }>(`/admin/apps/${key}/secret`),

  /** The newest 200, of one person's and only the failed ones if asked. */
  signIns: (filter: { person?: string; failed?: boolean } = {}) => {
    const query = new URLSearchParams({
      ...(filter.person ? { person: filter.person } : {}),
      ...(filter.failed ? { failed: "1" } : {}),
    }).toString();
    return get<SignInEntry[]>(`/admin/sign-ins${query ? `?${query}` : ""}`);
  },
};

export const messageOf = (err: unknown) =>
  err instanceof ApiError ? err.message : "Something went wrong. Try again.";
