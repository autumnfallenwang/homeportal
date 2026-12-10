"use client";

import type { Me } from "@homeportal/shared";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Loading } from "@/components/form";
import { api } from "@/lib/api";

const MeContext = createContext<Me | null>(null);

/** The signed-in person, inside a `SessionGate`. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() used outside a SessionGate");
  return me;
}

/**
 * Shows its children only when signed in; otherwise goes to /sign-in. Convenience only: the API checks every call.
 *
 * Only a 401 means signed out. When the API doesn't answer, as while a deploy restarts it, the page waits and asks
 * again instead of sending people to sign in.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = async (attempt: number) => {
      try {
        const result = await api.me();
        if (cancelled) return;
        if (!result) return router.replace("/sign-in");
        setUnreachable(false);
        setMe(result);
      } catch {
        if (cancelled) return;
        setUnreachable(true);
        retry = setTimeout(() => void check(attempt + 1), Math.min(1_000 * 2 ** attempt, 10_000));
      }
    };
    void check(0);
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [router]);

  if (!me)
    return <Loading>{unreachable && "Can't reach the portal right now. Trying again…"}</Loading>;
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}
