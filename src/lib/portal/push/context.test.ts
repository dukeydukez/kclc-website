import { describe, expect, it } from "vitest";
import { detectPushContext, iosVersion } from "./context";

const IPHONE = (v: string) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1`;
const IPAD_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";

const full = {
  userAgent: FIREFOX,
  maxTouchPoints: 0,
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  permission: "default" as const,
  subscribed: false,
  optedInBefore: false,
};

describe("iosVersion", () => {
  it("reads OS 16_4 style strings", () => {
    expect(iosVersion(IPHONE("16_4"))).toEqual({ major: 16, minor: 4 });
    expect(iosVersion(IPHONE("17_5_1"))).toEqual({ major: 17, minor: 5 });
  });
  it("is null for non-iOS and for desktop-mode iPads", () => {
    expect(iosVersion(ANDROID)).toBeNull();
    expect(iosVersion(IPAD_DESKTOP)).toBeNull();
  });
});

describe("detectPushContext", () => {
  it("sends an iPhone tab on iOS 17.5 to Add to Home Screen", () => {
    expect(
      detectPushContext({ ...full, userAgent: IPHONE("17_5"), maxTouchPoints: 5, hasPushManager: false }),
    ).toBe("ios-add-to-home-screen");
  });
  it("asks for an update on iOS 16.3, tab or standalone", () => {
    const ua = IPHONE("16_3");
    expect(detectPushContext({ ...full, userAgent: ua, maxTouchPoints: 5, hasPushManager: false })).toBe("ios-needs-update");
    expect(detectPushContext({ ...full, userAgent: ua, maxTouchPoints: 5, standalone: true, hasPushManager: false })).toBe("ios-needs-update");
  });
  it("is ready on iOS 16.4 standalone", () => {
    expect(detectPushContext({ ...full, userAgent: IPHONE("16_4"), maxTouchPoints: 5, standalone: true })).toBe("ready");
  });
  it("treats a desktop-mode iPad tab as iOS", () => {
    expect(detectPushContext({ ...full, userAgent: IPAD_DESKTOP, maxTouchPoints: 5, hasPushManager: false })).toBe("ios-add-to-home-screen");
  });
  it("is ready on Android Chrome and desktop Firefox", () => {
    expect(detectPushContext({ ...full, userAgent: ANDROID, maxTouchPoints: 5 })).toBe("ready");
    expect(detectPushContext(full)).toBe("ready");
  });
  it("does not mistake a real Mac for iOS", () => {
    expect(detectPushContext({ ...full, userAgent: IPAD_DESKTOP, maxTouchPoints: 0 })).toBe("ready");
  });
  it("maps permission and subscription states", () => {
    expect(detectPushContext({ ...full, permission: "denied" })).toBe("denied");
    expect(detectPushContext({ ...full, permission: "granted", subscribed: true })).toBe("subscribed");
    expect(detectPushContext({ ...full, permission: "granted", optedInBefore: true })).toBe("lost");
    expect(detectPushContext({ ...full, permission: "granted" })).toBe("ready");
    expect(detectPushContext({ ...full, permission: null })).toBe("ready");
  });
  it("is unsupported without a service worker, push manager or Notification", () => {
    expect(detectPushContext({ ...full, hasServiceWorker: false })).toBe("unsupported");
    expect(detectPushContext({ ...full, hasPushManager: false })).toBe("unsupported");
    expect(detectPushContext({ ...full, hasNotification: false })).toBe("unsupported");
  });
});

describe("detectPushContext after a handover or a permission reset", () => {
  it("granted, not subscribed and no opt-in flag (handover cleared it) is ready", () => {
    expect(detectPushContext({ ...full, permission: "granted", subscribed: false, optedInBefore: false })).toBe("ready");
  });
  it("permission reset to default with the flag still set is ready, never lost", () => {
    expect(detectPushContext({ ...full, permission: "default", subscribed: false, optedInBefore: true })).toBe("ready");
  });
  it("granted with the flag and no subscription is lost", () => {
    expect(detectPushContext({ ...full, permission: "granted", subscribed: false, optedInBefore: true })).toBe("lost");
  });
});
