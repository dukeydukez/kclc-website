"use client";

import { useEffect } from "react";
import { loadMyBadge } from "@/lib/portal/push/actions";
import { applyBadge } from "@/lib/portal/push/badge";

/**
 * Keeps the app-icon number true: reads it on open and every time the app
 * comes back to the foreground. Renders nothing, never throws.
 */
export function BadgeSync({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const sync = () => {
      loadMyBadge()
        .then((count) => {
          if (live) return applyBadge(count);
        })
        .catch(() => {
          // Network or deploy skew: the badge just stays as it was.
        });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled]);
  return null;
}
