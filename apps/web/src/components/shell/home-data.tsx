"use client";

import type { HomeResponse } from "@homeportal/shared";
import { createContext, type ReactNode, useContext } from "react";
import { useLoad } from "@/components/use-load";
import { api } from "@/lib/api";

interface HomeData {
  home: HomeResponse | null;
  error: string | null;
  /** After an admin changes an app: its name or icon is in the sidebar. */
  reload: () => Promise<void>;
}

const HomeContext = createContext<HomeData | null>(null);

/** The apps this person can open, loaded once for both the front page and the sidebar. */
export function HomeProvider({ children }: { children: ReactNode }) {
  const { data, error, reload } = useLoad(api.home);
  return (
    <HomeContext.Provider value={{ home: data, error, reload }}>{children}</HomeContext.Provider>
  );
}

export function useHome(): HomeData {
  const value = useContext(HomeContext);
  if (!value) throw new Error("useHome() used outside a HomeProvider");
  return value;
}
