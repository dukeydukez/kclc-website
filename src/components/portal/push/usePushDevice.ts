"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { forgetPushDevice, savePushSubscription } from "@/lib/portal/push/actions";
import { type PushContext, detectPushContext, isIos } from "@/lib/portal/push/context";
import {
  DEVICE_ID_KEY,
  OPTED_IN_KEY,
  PUSH_CHANGED_EVENT,
  announcePushChange,
  applicationServerKey,
  browserFacts,
  clearLocalOptIn,
  currentSubscription,
  notificationPermission,
  portalRegistration,
  readStored,
  removeStored,
  subscriptionJson,
  unsubscribeQuietly,
  writeStored,
} from "./browser";

const GENERIC = "Something went wrong. Please try again.";

export type PushDevice = {
  /** Null while the device is still being checked. */
  context: PushContext | null;
  /** The saved row's id for this device, when it's subscribed. */
  deviceId: string | null;
  ios: boolean;
  busy: boolean;
  error: string | null;
  /** True after this person tapped and the browser said no, in this visit. */
  justDenied: boolean;
  /** True once this device is subscribed and saved. */
  turnOn: () => Promise<boolean>;
  turnOffHere: () => Promise<void>;
  /** After "Remove" of this device's own row: unsubscribe here too. */
  dropHere: () => Promise<void>;
};

/**
 * This device's alert state, and the two taps that change it. Nothing here
 * runs a permission prompt or a subscribe on load: turnOn() must be called
 * from a click. The handover check lives in PushDeviceCheck, not here.
 * `active` false (feature off, or a preview) reads nothing from the browser.
 */
export function usePushDevice(vapidKey: string | null, active = true): PushDevice {
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const subscription = useRef<PushSubscription | null>(null);
  const [context, setContext] = useState<PushContext | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justDenied, setJustDenied] = useState(false);
  const live = useRef(true);
  // Only the latest read may set state: an early read still waiting for the worker must not undo a later one.
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    const facts = browserFacts();
    const reg = facts.hasServiceWorker ? await portalRegistration() : null;
    const sub = await currentSubscription(reg);
    const permission = notificationPermission();
    // The browser's permission was reset: the old opt-in no longer means anything,
    // so this person sees the first-time button, not "Turn alerts back on".
    if (permission === "default") clearLocalOptIn();
    if (!live.current || mine !== seq.current) return;
    registration.current = reg;
    subscription.current = sub;
    setIos(isIos(facts.userAgent, facts.maxTouchPoints));
    setDeviceId(sub ? readStored(DEVICE_ID_KEY) : null);
    setContext(
      detectPushContext({ ...facts, permission, subscribed: sub !== null, optedInBefore: readStored(OPTED_IN_KEY) === "1" }),
    );
  }, []);

  useEffect(() => {
    live.current = true;
    if (!active) return;
    const run = () => void refresh();
    run();
    window.addEventListener(PUSH_CHANGED_EVENT, run);
    return () => {
      live.current = false;
      window.removeEventListener(PUSH_CHANGED_EVENT, run);
    };
  }, [active, refresh]);

  const turnOn = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (typeof Notification === "undefined") return false;
    let permission: NotificationPermission;
    try {
      // First await in the tap: iOS only shows the prompt inside the gesture.
      permission = await Notification.requestPermission();
    } catch {
      setError(GENERIC);
      return false;
    }
    if (permission !== "granted") {
      setJustDenied(permission === "denied");
      await refresh();
      return false;
    }
    setBusy(true);
    try {
      // Tapped before the mount's check finished: look the worker up now.
      const reg = registration.current ?? (await portalRegistration());
      registration.current = reg;
      if (!reg?.pushManager || !vapidKey) {
        setError(GENERIC);
        return false;
      }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(vapidKey) });
      const json = subscriptionJson(sub);
      const saved = json ? await savePushSubscription(json) : ({ ok: false, error: GENERIC } as const);
      if (!saved.ok) {
        await unsubscribeQuietly(sub);
        setError(saved.error);
        return false;
      }
      writeStored(OPTED_IN_KEY, "1");
      if (saved.deviceId) writeStored(DEVICE_ID_KEY, saved.deviceId);
      else removeStored(DEVICE_ID_KEY);
      announcePushChange();
      return true;
    } catch {
      setError(GENERIC);
      return false;
    } finally {
      setBusy(false);
    }
  }, [refresh, vapidKey]);

  const turnOffHere = useCallback(async () => {
    const sub = subscription.current;
    if (!sub) return;
    setError(null);
    setBusy(true);
    try {
      const json = subscriptionJson(sub);
      // A refused forget still ends here: the device unsubscribes, the next send gets 410, and the drain deletes the row.
      if (json) await forgetPushDevice(json).catch(() => undefined);
      await unsubscribeQuietly(sub);
      clearLocalOptIn();
      announcePushChange();
    } finally {
      setBusy(false);
    }
  }, []);

  const dropHere = useCallback(async () => {
    await unsubscribeQuietly(subscription.current);
    clearLocalOptIn();
    announcePushChange();
  }, []);

  return { context, deviceId, ios, busy, error, justDenied, turnOn, turnOffHere, dropHere };
}
