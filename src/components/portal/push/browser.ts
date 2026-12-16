// Browser-side alert plumbing shared by the hook, the handover check and Sign out.
// Every helper here is quiet: an unsupported browser or a refused call ends in null or nothing.

import type { PushContextInput } from "@/lib/portal/push/context";
import { logPortalFailure } from "@/lib/portal/log";

/** Set after this device's first saved opt-in; read to tell `lost` from `ready`. */
export const OPTED_IN_KEY = "kclc-push-opted-in";
/** The saved row's id, so the device list can mark "This device". Not a secret. */
export const DEVICE_ID_KEY = "kclc-push-device-id";
/** When "Not now" was tapped on the home card (epoch ms). */
export const CARD_DISMISSED_KEY = "kclc-push-card-dismissed-at";
export const CARD_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
/** Fired on window when this device's subscription changes (handover, turn on or off). */
export const PUSH_CHANGED_EVENT = "kclc-push-changed";
/** The worker's scope, as RegisterWorker registers it. */
export const PORTAL_SCOPE = "/portal";

export type SubscriptionJson = { endpoint: string; keys: { p256dh: string; auth: string } };

export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or storage full: the opt-in still works, it just isn't remembered.
  }
}

export function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing to clear.
  }
}

/** Forgets that this device opted in (and which row it was). */
export function clearLocalOptIn(): void {
  removeStored(OPTED_IN_KEY);
  removeStored(DEVICE_ID_KEY);
}

export function announcePushChange(): void {
  window.dispatchEvent(new Event(PUSH_CHANGED_EVENT));
}

/** The portal worker's registration, or null. Waits briefly for a registration still in progress. */
export async function portalRegistration(waitMs = 3000): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const found = await navigator.serviceWorker.getRegistration(PORTAL_SCOPE);
    if (found) return found;
    if (!navigator.serviceWorker.ready) return null;
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs));
    return (await Promise.race([navigator.serviceWorker.ready, timeout])) ?? null;
  } catch (err) {
    logPortalFailure("push registration lookup", err);
    return null;
  }
}

/** This device's live subscription, or null. */
export async function currentSubscription(registration: ServiceWorkerRegistration | null): Promise<PushSubscription | null> {
  if (!registration?.pushManager) return null;
  try {
    return (await registration.pushManager.getSubscription()) ?? null;
  } catch (err) {
    logPortalFailure("push subscription lookup", err);
    return null;
  }
}

/** The endpoint and both keys, as the server actions expect them. Null when the browser left one out. */
export function subscriptionJson(subscription: PushSubscription): SubscriptionJson | null {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) return null;
  return { endpoint: json.endpoint, keys: { p256dh, auth } };
}

/** Unsubscribes locally. Never throws. */
export async function unsubscribeQuietly(subscription: PushSubscription | null): Promise<void> {
  if (!subscription) return;
  try {
    await subscription.unsubscribe();
  } catch (err) {
    logPortalFailure("push unsubscribe", err);
  }
}

/** The VAPID public key (base64url) as the bytes pushManager.subscribe() takes. */
export function applicationServerKey(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function notificationPermission(): PushContextInput["permission"] {
  if (typeof Notification === "undefined") return null;
  const p = Notification.permission;
  return p === "granted" || p === "denied" || p === "default" ? p : null;
}

/** Everything detectPushContext needs from the browser except the subscription and the flag. */
export function browserFacts(): Omit<PushContextInput, "subscribed" | "optedInBefore" | "permission"> {
  const nav = navigator as Navigator & { standalone?: boolean };
  let standalone = nav.standalone === true;
  try {
    standalone = standalone || window.matchMedia?.("(display-mode: standalone)").matches === true;
  } catch {
    // Old browsers without matchMedia: not standalone.
  }
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone,
    hasServiceWorker: "serviceWorker" in nav,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
  };
}
