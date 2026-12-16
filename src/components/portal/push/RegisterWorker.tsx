"use client";

import { useEffect } from "react";
import { logPortalFailure } from "@/lib/portal/log";
import { applyBadge } from "@/lib/portal/push/badge";

/**
 * With alerts on, registers the portal service worker. Registering asks the
 * person for nothing: no permission prompt, no subscription. With the switch
 * off, removes a worker installed earlier and clears the app-icon number, so
 * turning the feature off takes both away. Renders nothing and never throws.
 */
export function RegisterWorker({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    // applyBadge never throws; with no badge API it does nothing.
    if (!enabled) void applyBadge(0);
    if (!("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    if (enabled) {
      sw.register("/portal-sw.js", { scope: "/portal", updateViaCache: "none" }).catch((err: unknown) =>
        logPortalFailure("service worker registration", err),
      );
      return;
    }
    if (typeof sw.getRegistration !== "function") return;
    sw.getRegistration("/portal")
      .then((registration) => registration?.unregister())
      .catch((err: unknown) => logPortalFailure("service worker removal", err));
  }, [enabled]);
  return null;
}
