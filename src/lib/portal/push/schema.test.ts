import { describe, expect, it } from "vitest";
import {
  PUSH_ENDPOINT_HOSTS,
  deviceIdSchema,
  prefInputSchema,
  pushEndpointSchema,
  subscriptionInputSchema,
} from "./schema";

const P256 = "B" + "a".repeat(86);
const AUTH = "x".repeat(22) + "-_";

describe("pushEndpointSchema", () => {
  it("lists the four hosts", () => {
    expect(PUSH_ENDPOINT_HOSTS).toHaveLength(4);
  });
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://web.push.apple.com/Qabc123",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ])("accepts %s", (u) => {
    expect(pushEndpointSchema.safeParse(u).success).toBe(true);
  });
  it.each([
    "http://fcm.googleapis.com/x",
    "https://example.com/",
    "https://fcm.googleapis.com.evil.com/x",
    "https://push.apple.com.evil.com/",
    "https://push.apple.com/x",
    "https://fcm.googleapis.com@evil.com/",
    "https://user:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "HTTPS://fcm.googleapis.com/x",
    "https://FCM.googleapis.com/x",
    "https://evilnotify.windows.com/x",
    "https://fcm.googleapis.com/x y",
    "https://fcm.googleapis.com/x\n",
    "https://fcm.googleapis.com\\@evil.com/",
    `https://fcm.googleapis.com/${"a".repeat(1001)}`,
  ])("refuses %j", (u) => {
    expect(pushEndpointSchema.safeParse(u).success).toBe(false);
  });
  it("accepts exactly 1,000 characters and refuses 1,001", () => {
    const head = "https://fcm.googleapis.com/";
    expect(pushEndpointSchema.safeParse(head + "a".repeat(1000 - head.length)).success).toBe(true);
    expect(pushEndpointSchema.safeParse(head + "a".repeat(1001 - head.length)).success).toBe(false);
  });
});

describe("subscriptionInputSchema", () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
  it("accepts valid keys", () => {
    expect(subscriptionInputSchema.safeParse({ endpoint, keys: { p256dh: P256, auth: AUTH } }).success).toBe(true);
  });
  it("refuses + and / and wrong lengths", () => {
    const bad = [
      { p256dh: P256.slice(0, -1) + "+", auth: AUTH },
      { p256dh: P256.slice(0, -1) + "/", auth: AUTH },
      { p256dh: "a".repeat(79), auth: AUTH },
      { p256dh: "a".repeat(101), auth: AUTH },
      { p256dh: P256, auth: "a".repeat(15) },
      { p256dh: P256, auth: "a".repeat(33) },
      { p256dh: P256, auth: "ab+d".repeat(5) },
    ];
    for (const keys of bad) {
      expect(subscriptionInputSchema.safeParse({ endpoint, keys }).success).toBe(false);
    }
  });
});

describe("prefInputSchema and deviceIdSchema", () => {
  it("takes only the six user categories", () => {
    expect(prefInputSchema.safeParse({ category: "birthdays", on: true }).success).toBe(true);
    expect(prefInputSchema.safeParse({ category: "test", on: true }).success).toBe(false);
    expect(prefInputSchema.safeParse({ category: "updates", on: "yes" }).success).toBe(false);
  });
  it("takes a uuid", () => {
    expect(deviceIdSchema.safeParse({ id: "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b" }).success).toBe(true);
    expect(deviceIdSchema.safeParse({ id: "nope" }).success).toBe(false);
  });
});
