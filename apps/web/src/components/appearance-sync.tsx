"use client";

import { useEffect } from "react";
import { APPEARANCE_EVENT, applyAppearance, MODE_KEY, SIZE_KEY } from "@/lib/appearance";

/**
 * Keeps the page in step after the boot script: when the device switches light and dark (for "System"), and when
 * another tab of the portal changes a choice. On every page, the sign-in pages too.
 */
export function AppearanceSync() {
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onDevice = () => applyAppearance();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === MODE_KEY || e.key === SIZE_KEY) applyAppearance();
    };
    media.addEventListener("change", onDevice);
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener("change", onDevice);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}

/** The current choices, kept up to date: for the Appearance page. */
export function onAppearanceChange(listener: () => void): () => void {
  window.addEventListener(APPEARANCE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(APPEARANCE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
