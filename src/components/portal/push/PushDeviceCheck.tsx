"use client";

import { useEffect, useRef } from "react";
import { logPortalFailure } from "@/lib/portal/log";
import { forgetPushDevice, touchPushDevice } from "@/lib/portal/push/actions";
import { applyBadge } from "@/lib/portal/push/badge";
import {
  announcePushChange,
  clearLocalOptIn,
  currentSubscription,
  portalRegistration,
  subscriptionJson,
  unsubscribeQuietly,
} from "./browser";
import { useViewAs } from "../view-as/ViewAsContext";

/**
 * The handover check, on every signed-in portal page while alerts are on. With a
 * live subscription on this device, asks whether it's saved as the signed-in
 * person's (which also refreshes last_seen_at). When it isn't (another person's
 * row, or a pruned one), forgets the old row, unsubscribes here and clears the
 * badge. It never subscribes anyone: the new person opts in with their own tap.
 * An error does nothing. Renders nothing.
 */
export function PushDeviceCheck({ enabled }: { enabled: boolean }) {
  // Once per shell mount. The shell stays mounted across client navigation, so this
  // doesn't repeat on every page; the bare sign-in route unmounts it, so a fresh
  // sign-in (the handover case) mounts it again and re-runs the check.
  // The frame doesn't mount this while viewing as someone; off here too, as a second line.
  const { readOnly } = useViewAs();
  const ran = useRef(false);
  useEffect(() => {
    if (!enabled || readOnly || ran.current) return;
    ran.current = true;
    void check();
  }, [enabled, readOnly]);
  return null;
}

async function check(): Promise<void> {
  try {
    const subscription = await currentSubscription(await portalRegistration());
    const json = subscription ? subscriptionJson(subscription) : null;
    if (!subscription || !json) return;
    const touched = await touchPushDevice({ endpoint: json.endpoint });
    if (!touched.ok || touched.owned) return;
    const forgot = await forgetPushDevice(json);
    if (!forgot.ok) logPortalFailure("push handover forget", new Error("refused"));
    await unsubscribeQuietly(subscription);
    clearLocalOptIn();
    await applyBadge(0);
    announcePushChange();
  } catch (err) {
    logPortalFailure("push device check", err);
  }
}
