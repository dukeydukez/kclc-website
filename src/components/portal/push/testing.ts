// Test helper only: a stubbed browser with a portal worker, push and notifications.
import { vi } from "vitest";

export const TEST_ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-one";
export const TEST_KEYS = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
// 65 bytes of 4s, base64url, the shape of a real VAPID public key.
export const TEST_VAPID_KEY = "BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQ";

export const IPHONE_TAB_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";

export type FakeSubscription = {
  endpoint: string;
  toJSON: () => { endpoint: string; keys: { p256dh: string; auth: string } };
  unsubscribe: ReturnType<typeof vi.fn>;
};

export function fakeSubscription(endpoint = TEST_ENDPOINT): FakeSubscription {
  return {
    endpoint,
    toJSON: () => ({ endpoint, keys: { ...TEST_KEYS } }),
    unsubscribe: vi.fn(async () => true),
  };
}

type Options = {
  permission?: NotificationPermission;
  subscribed?: boolean;
  /** What requestPermission() resolves to. */
  answer?: NotificationPermission;
  userAgent?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  /** False: no portal worker is registered. */
  registered?: boolean;
};

/** Installs the stubs and returns the spies. Call restorePushBrowser() after each test. */
export function stubPushBrowser(opts: Options = {}) {
  const state = { permission: opts.permission ?? "default", subscription: opts.subscribed ? fakeSubscription() : null };
  const created = fakeSubscription();
  const requestPermission = vi.fn(async () => {
    state.permission = opts.answer ?? "granted";
    return state.permission;
  });
  const getSubscription = vi.fn(async () => state.subscription);
  const subscribe = vi.fn(async () => {
    state.subscription = created;
    return created;
  });
  const unregister = vi.fn(async () => true);
  const registration = { scope: "http://localhost/portal", pushManager: { getSubscription, subscribe }, unregister };
  const getRegistration = vi.fn(async () => (opts.registered === false ? undefined : registration));
  Object.defineProperty(navigator, "serviceWorker", {
    value: { getRegistration, register: vi.fn(async () => registration), ready: new Promise(() => undefined) },
    configurable: true,
  });
  Object.defineProperty(navigator, "userAgent", { value: opts.userAgent ?? DESKTOP_UA, configurable: true });
  Object.defineProperty(navigator, "maxTouchPoints", { value: opts.maxTouchPoints ?? 0, configurable: true });
  vi.stubGlobal("PushManager", function PushManager() {});
  vi.stubGlobal("Notification", {
    get permission() {
      return state.permission;
    },
    requestPermission,
  });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("standalone") && opts.standalone === true }));
  const setAppBadge = vi.fn(async () => undefined);
  const clearAppBadge = vi.fn(async () => undefined);
  Object.defineProperty(navigator, "setAppBadge", { value: setAppBadge, configurable: true });
  Object.defineProperty(navigator, "clearAppBadge", { value: clearAppBadge, configurable: true });
  return { state, created, requestPermission, getSubscription, subscribe, getRegistration, unregister, setAppBadge, clearAppBadge };
}

export function restorePushBrowser(): void {
  for (const key of ["serviceWorker", "userAgent", "maxTouchPoints", "setAppBadge", "clearAppBadge"]) {
    Reflect.deleteProperty(navigator, key);
  }
  vi.unstubAllGlobals();
}
