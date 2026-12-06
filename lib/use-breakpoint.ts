"use client";

import { useSyncExternalStore } from "react";

export type ViewportTier = "mobile" | "tablet" | "desktop";

function getClientViewportTier(): ViewportTier {
  if (typeof window === "undefined") return "desktop";
  if (window.matchMedia("(max-width: 639.98px)").matches) {
    return "mobile";
  }
  if (window.matchMedia("(max-width: 1023.98px)").matches) {
    return "tablet";
  }
  return "desktop";
}

function subscribeViewportTier(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mobileMql = window.matchMedia("(max-width: 639.98px)");
  const tabletMql = window.matchMedia("(max-width: 1023.98px)");
  mobileMql.addEventListener("change", callback);
  tabletMql.addEventListener("change", callback);
  return () => {
    mobileMql.removeEventListener("change", callback);
    tabletMql.removeEventListener("change", callback);
  };
}

export function useViewportTier(): ViewportTier {
  return useSyncExternalStore(
    subscribeViewportTier,
    getClientViewportTier,
    () => "desktop"
  );
}
