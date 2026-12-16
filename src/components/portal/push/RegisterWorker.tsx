"use client";

import { useEffect } from "react";
import { logPortalFailure } from "@/lib/portal/log";

/**
 * With alerts on, registers the portal service worker. Registering asks the
 * person for nothing: no permission prompt, no subscription. With the switch
 * off, removes a worker installed earlier, so turning the feature off takes it
 * away too. Renders nothing and never throws.
 */
export function RegisterWorker({ enabled }: { enabled: boolean }) {
  useEffect(() => {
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
