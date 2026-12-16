"use client";

import { useEffect } from "react";
import { logPortalFailure } from "@/lib/portal/log";

/**
 * Registers the portal service worker. Registering asks the person for nothing:
 * no permission prompt, no subscription. Renders nothing.
 */
export function RegisterWorker({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/portal-sw.js", { scope: "/portal", updateViaCache: "none" })
      .catch((err: unknown) => logPortalFailure("service worker registration", err));
  }, [enabled]);
  return null;
}
