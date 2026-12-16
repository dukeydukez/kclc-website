import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The real library is never loaded here: every send goes through the fakes below.
vi.mock("web-push", () => ({
  sendNotification: vi.fn(),
  setVapidDetails: vi.fn(),
  WebPushError: class WebPushError extends Error {},
}));

const { sendToDevice, mapSendStatus } = await import("./send");
const { deliveryOptions } = await import("./payload");

const FCM = "https://fcm.googleapis.com/fcm/send/secret-device-token-abc";
const APPLE = "https://web.push.apple.com/QSecretAppleToken";
const MOZILLA = "https://updates.push.services.mozilla.com/wpush/v2/secret";
const target = (endpoint = FCM) => ({
  id: "6a0c1f4e-2b3d-4c5e-8f9a-0b1c2d3e4f5a",
  endpoint,
  p256dh: "p".repeat(87),
  auth: "a".repeat(22),
});
const payload = { v: 1 as const, title: "t", body: "b", url: "/portal", badge: 0, tag: "test" };
const CONFIG = { subject: "mailto:admin@kclcministries.org", publicKey: "pub", privateKey: "priv" };

/** A rejection shaped like web-push's WebPushError (it carries statusCode). */
function pushError(statusCode: number) {
  return Object.assign(new Error("Received unexpected response code"), { name: "WebPushError", statusCode, endpoint: FCM });
}

function deps(send: (...args: unknown[]) => Promise<{ statusCode: number }>) {
  return {
    sendNotification: vi.fn(send),
    setVapidDetails: vi.fn(),
    vapidConfig: () => CONFIG,
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("mapSendStatus", () => {
  it("maps each status as the spec lists", () => {
    expect(mapSendStatus(201, FCM)).toBe("delivered");
    expect(mapSendStatus(404, FCM)).toBe("gone");
    expect(mapSendStatus(410, APPLE)).toBe("gone");
    expect(mapSendStatus(413, FCM)).toBe("too_big");
    expect(mapSendStatus(429, FCM)).toBe("retry");
    expect(mapSendStatus(500, FCM)).toBe("retry");
    expect(mapSendStatus(503, APPLE)).toBe("retry");
    expect(mapSendStatus(null, FCM)).toBe("retry");
    expect(mapSendStatus(403, FCM)).toBe("device_failed");
    expect(mapSendStatus(403, APPLE)).toBe("config");
    expect(mapSendStatus(403, MOZILLA)).toBe("config");
    expect(mapSendStatus(400, FCM)).toBe("config");
    expect(mapSendStatus(401, APPLE)).toBe("config");
  });

  it("only the real FCM host counts as FCM", () => {
    expect(mapSendStatus(403, "https://fcm.googleapis.com.evil.example/x")).toBe("config");
    expect(mapSendStatus(403, "not a url")).toBe("config");
  });
});

describe("sendToDevice", () => {
  it("delivers on 201 and sends the category's TTL, urgency and topic with a 10 second socket timeout", async () => {
    const d = deps(async () => ({ statusCode: 201 }));
    const out = await sendToDevice(target(), payload, deliveryOptions("updates"), d);
    expect(out).toEqual({ result: "delivered", status: 201 });
    expect(d.sendNotification).toHaveBeenCalledWith(
      { endpoint: FCM, keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) } },
      JSON.stringify(payload),
      { TTL: 86400, urgency: "normal", topic: "updates", timeout: 10000 },
    );
  });

  it("passes the birthday options through", async () => {
    const d = deps(async () => ({ statusCode: 201 }));
    await sendToDevice(target(), payload, deliveryOptions("birthdays"), d);
    expect(d.sendNotification.mock.calls[0]?.[2]).toEqual({ TTL: 43200, urgency: "low", topic: "birthdays", timeout: 10000 });
  });

  it("sets the VAPID details once across two sends", async () => {
    const d = deps(async () => ({ statusCode: 201 }));
    await sendToDevice(target(), payload, deliveryOptions("test"), d);
    await sendToDevice(target(APPLE), payload, deliveryOptions("test"), d);
    expect(d.setVapidDetails).toHaveBeenCalledTimes(1);
    expect(d.setVapidDetails).toHaveBeenCalledWith(CONFIG.subject, CONFIG.publicKey, CONFIG.privateKey);
  });

  it("maps a rejected status through the table", async () => {
    const cases: [string, number, string][] = [
      [FCM, 404, "gone"],
      [APPLE, 410, "gone"],
      [FCM, 413, "too_big"],
      [FCM, 429, "retry"],
      [APPLE, 502, "retry"],
      [FCM, 403, "device_failed"],
      [APPLE, 403, "config"],
      [MOZILLA, 400, "config"],
    ];
    for (const [endpoint, status, result] of cases) {
      const d = deps(async () => {
        throw pushError(status);
      });
      expect(await sendToDevice(target(endpoint), payload, deliveryOptions("updates"), d), `${status} ${endpoint}`).toEqual({
        result,
        status,
      });
    }
  });

  it("treats a thrown network error as retry", async () => {
    const d = deps(async () => {
      throw Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });
    });
    expect(await sendToDevice(target(), payload, deliveryOptions("updates"), d)).toEqual({ result: "retry", status: null });
  });

  it("is retry when the send never settles, after the 10 second total limit", async () => {
    vi.useFakeTimers();
    const d = deps(() => new Promise<{ statusCode: number }>(() => {}));
    const pending = sendToDevice(target(), payload, deliveryOptions("updates"), d);
    await vi.advanceTimersByTimeAsync(9_999);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ result: "retry", status: null });
  });

  it("is config, with no send, when VAPID is missing", async () => {
    const d = { ...deps(async () => ({ statusCode: 201 })), vapidConfig: () => null };
    expect(await sendToDevice(target(), payload, deliveryOptions("updates"), d)).toEqual({ result: "config", status: null });
    expect(d.sendNotification).not.toHaveBeenCalled();
  });

  it("logs the status and the endpoint's host, never the full endpoint or the error", async () => {
    const d = deps(async () => {
      throw pushError(410);
    });
    await sendToDevice(target(), payload, deliveryOptions("updates"), d);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("fcm.googleapis.com");
    expect(logged).toContain("410");
    expect(logged).not.toContain("secret-device-token");
    expect(logged).not.toContain("/fcm/send");
  });

  it("logs nothing on a delivery", async () => {
    const d = deps(async () => ({ statusCode: 201 }));
    await sendToDevice(target(), payload, deliveryOptions("updates"), d);
    expect(console.error).not.toHaveBeenCalled();
  });
});
