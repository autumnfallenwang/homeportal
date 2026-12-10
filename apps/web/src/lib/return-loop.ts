// Someone who is already signed in and comes from an app goes straight back to it. If that app can't see the session
// (a wrong cookie domain, say), it would send them here again, and so on forever. So the second time within a few
// seconds, the page stops and asks.

const KEY = "homeportal.sent-back";
const WINDOW_MS = 10_000;

type Store = Pick<Storage, "getItem" | "setItem">;

/** Notes that we're sending someone back to `url`. True when we just did that, so it's a loop. */
export function sentBackJustNow(store: Store, url: string, now = Date.now()): boolean {
  const { origin } = new URL(url);
  let last: { origin?: unknown; at?: unknown } | null = null;
  try {
    last = JSON.parse(store.getItem(KEY) ?? "null");
  } catch {
    // Not ours: treat it as nothing.
  }
  store.setItem(KEY, JSON.stringify({ origin, at: now }));
  return last?.origin === origin && typeof last.at === "number" && now - last.at < WINDOW_MS;
}
