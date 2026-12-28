"use client";

import { useCallback, useSyncExternalStore, type ComponentProps } from "react";
import type { PushContext } from "@/lib/portal/push/context";
import { Button, Card } from "../ui";
import { AddToHomeScreenGuide } from "./AddToHomeScreenGuide";
import { CARD_DISMISSED_KEY, CARD_DISMISS_MS, readStored, writeStored } from "./browser";
import { DeniedHelp } from "./DeniedHelp";
import { LOST_BODY, QUIET_LINE } from "./copy";
import { usePushDevice } from "./usePushDevice";
import { useViewAs } from "../view-as/ViewAsContext";

const DISMISS_EVENT = "kclc-push-card-dismissed";
const READY_BODY = "Know when your event is approved or someone replies to you.";

function subscribeDismissed(onChange: () => void): () => void {
  window.addEventListener(DISMISS_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DISMISS_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function dismissedNow(): boolean {
  const at = Number(readStored(CARD_DISMISSED_KEY));
  return Number.isFinite(at) && at > 0 && Date.now() - at < CARD_DISMISS_MS;
}

/**
 * The home card: "Get alerts on this device". Shown for the tap-to-turn-on
 * states and the iPhone Safari-tab guide; hidden on a subscribed device, after
 * "Not now" for 30 days, and with the feature off. `preview` freezes a state
 * and never touches the browser or the server.
 */
function PushOptInCardBody({
  enabled,
  vapidKey,
  preview,
}: {
  enabled: boolean;
  vapidKey: string | null;
  preview?: PushContext;
}) {
  const device = usePushDevice(vapidKey, enabled && !preview);
  // Hidden on the server and until the browser says otherwise.
  const dismissed = useSyncExternalStore(subscribeDismissed, preview ? () => false : dismissedNow, () => true);
  const dismiss = useCallback(() => {
    if (preview) return;
    writeStored(CARD_DISMISSED_KEY, String(Date.now()));
    window.dispatchEvent(new Event(DISMISS_EVENT));
  }, [preview]);

  if (!enabled || dismissed) return null;
  const context = preview ?? device.context;
  const showDenied = context === "denied" && device.justDenied;
  if (context !== "ready" && context !== "lost" && context !== "ios-add-to-home-screen" && !showDenied) return null;

  const turnOn = () => {
    if (!preview) void device.turnOn();
  };

  return (
    <Card id="alerts-card-heading" title="Get alerts on this device">
      {context === "ios-add-to-home-screen" ? (
        <AddToHomeScreenGuide />
      ) : showDenied ? (
        <DeniedHelp ios={device.ios} />
      ) : (
        <>
          <p className="text-sm text-darktext">{context === "lost" ? LOST_BODY : READY_BODY}</p>
          <p className="mt-2 text-sm text-subtext">{QUIET_LINE}</p>
          {device.error ? (
            <p role="alert" className="mt-3 rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
              {device.error}
            </p>
          ) : null}
        </>
      )}
      {/* Under the guide only the quiet "Not now" follows. Its 44px box has 12px above the text, */}
      {/* so mt-1 puts the text 16px below the guide, the gap the ready card leaves above its buttons. */}
      <div className={`${context === "ios-add-to-home-screen" ? "mt-1" : "mt-4"} flex flex-wrap items-center gap-3`}>
        {context === "ready" || context === "lost" ? (
          <Button onClick={turnOn} disabled={device.busy}>
            {context === "lost" ? "Turn alerts back on" : "Turn on alerts"}
          </Button>
        ) : null}
        <Button variant="quiet" onClick={dismiss}>
          Not now
        </Button>
      </div>
    </Card>
  );
}

/**
 * Never shown while viewing as someone: push_subscriptions stays on the signed-in admin, and turning alerts on is a write.
 */
export function PushOptInCard(props: ComponentProps<typeof PushOptInCardBody>) {
  const { readOnly } = useViewAs();
  return readOnly ? null : <PushOptInCardBody {...props} />;
}
