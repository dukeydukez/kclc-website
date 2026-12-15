// Keeps every open portal tab in this browser in step with the "Show me as online" switch.
// Other devices catch up when their tab becomes visible again (see useOnlinePresence).

import { ONLINE_PREF_EVENT, type OnlinePrefDetail } from "./presence";

/** BroadcastChannel name shared by every tab of this browser. */
export const PREF_CHANNEL = "portal:online-pref";
/** localStorage key written when BroadcastChannel isn't available; other tabs hear its `storage` event. */
export const PREF_STORAGE_KEY = "portal:online-pref";

function parse(value: unknown): boolean | null {
  const showOnline = (value as Partial<OnlinePrefDetail> | null)?.showOnline;
  return typeof showOnline === "boolean" ? showOnline : null;
}

function openBus(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "function" ? new BroadcastChannel(PREF_CHANNEL) : null;
  } catch {
    return null;
  }
}

/** Tells this tab (window event) and every other tab (BroadcastChannel, else localStorage) about a saved switch. */
export function announcePref(showOnline: boolean): void {
  const detail: OnlinePrefDetail = { showOnline };
  window.dispatchEvent(new CustomEvent<OnlinePrefDetail>(ONLINE_PREF_EVENT, { detail }));
  const bus = openBus();
  if (bus) {
    try {
      bus.postMessage(detail);
    } catch {
      // Another tab misses it and catches up on its next navigation or visibility change.
    } finally {
      bus.close();
    }
    return;
  }
  try {
    // A timestamp makes repeat values still count as a change, so the storage event fires.
    localStorage.setItem(PREF_STORAGE_KEY, JSON.stringify({ ...detail, at: Date.now() }));
  } catch {
    // Storage blocked: same as above.
  }
}

/** Calls `cb` whenever this tab or another tab saves the switch. Returns the cleanup. */
export function onPrefChange(cb: (showOnline: boolean) => void): () => void {
  const deliver = (value: unknown) => {
    const showOnline = parse(value);
    if (showOnline !== null) cb(showOnline);
  };
  const onWindow = (e: Event) => deliver((e as CustomEvent<OnlinePrefDetail>).detail);
  const onMessage = (e: MessageEvent) => deliver(e.data);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== PREF_STORAGE_KEY || e.newValue === null) return;
    try {
      deliver(JSON.parse(e.newValue));
    } catch {
      // Not ours, or garbled: ignore.
    }
  };

  const bus = openBus();
  window.addEventListener(ONLINE_PREF_EVENT, onWindow);
  window.addEventListener("storage", onStorage);
  bus?.addEventListener("message", onMessage);
  return () => {
    window.removeEventListener(ONLINE_PREF_EVENT, onWindow);
    window.removeEventListener("storage", onStorage);
    bus?.removeEventListener("message", onMessage);
    bus?.close();
  };
}
