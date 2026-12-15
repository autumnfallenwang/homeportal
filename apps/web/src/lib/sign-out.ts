// Signing out of the portal, and of the apps signed in to through it (ADR 0016).
//
// The portal's answer lists the own sign-out addresses of the apps signed in to from this session (Argo CD,
// Grafana). This page calls them from the browser, which sends each app its cookie: every home address is on the same
// site (arch.internal). The app then ends its session at once. The answers can't be read (no-cors) and needn't be: the
// app has already acted when it answers. If an app doesn't answer within three seconds, the portal's own check ends its
// session within a minute anyway (ADR 0015).

import { api } from "./api";

type Fetch = (url: string, init: RequestInit) => Promise<unknown>;

/** Call each app's sign-out address with its cookies; done when all have answered, or after `waitMs`. */
export async function signOutOfApps(
  urls: readonly string[],
  { fetcher = fetch as Fetch, waitMs = 3000 }: { fetcher?: Fetch; waitMs?: number } = {},
): Promise<void> {
  const calls = urls
    .filter((url) => /^https?:\/\//.test(url))
    .map((url) =>
      fetcher(url, { mode: "no-cors", credentials: "include", cache: "no-store" }).catch(() => {}),
    );
  if (!calls.length) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });
  await Promise.race([Promise.allSettled(calls), wait]);
  clearTimeout(timer);
}

/** Sign out of the portal, then of the apps signed in to through it. Never throws. */
export async function signOut(): Promise<void> {
  const answer = await api.signOut().catch(() => null);
  await signOutOfApps(answer?.appSignOuts ?? []);
}
