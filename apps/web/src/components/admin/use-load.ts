"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { messageOf } from "@/lib/api";

/** Loads once, and again on `reload()`, keeping the old data on screen meanwhile. `load` must not change. */
export function useLoad<T>(load: () => Promise<T>) {
  const first = useRef(load);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setData(await first.current());
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  return { data, error, reload };
}
