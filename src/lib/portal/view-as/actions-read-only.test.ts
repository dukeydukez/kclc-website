import { afterEach, describe, expect, it, vi } from "vitest";
import type { PortalViewer } from "./viewer";

// Write actions that act on "my" rows refuse while a Super Admin is viewing as
// someone, before any Supabase client exists. The database refuses too; this
// keeps the error neutral and the admin's own rows untouched.

vi.mock("server-only", () => ({}));

const T = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VIEWING: PortalViewer = {
  uid: T,
  realUid: A,
  viewingAs: { id: T, name: "Celine Robinson", firstName: "Celine", role: "staff", ministries: [], expiresAt: "2026-12-27T18:30:00Z", mfaEnrolled: true },
};
const READ_ONLY = { ok: false, error: "Read-only while viewing as Celine." };

const createPortalServerClient = vi.fn(async () => {
  throw new Error("no client while viewing");
});
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient }));
vi.mock("@/lib/portal/view-as/viewer", async () => ({
  ...(await vi.importActual<typeof import("./viewer")>("./viewer")),
  getPortalViewer: async () => VIEWING,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [] }) }));
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain: vi.fn() }));
vi.mock("@/lib/portal/auth/throttle", () => ({ allowPushSave: vi.fn(async () => "allowed") }));
vi.mock("@/lib/portal/env", async () => ({
  ...(await vi.importActual<typeof import("../env")>("../env")),
  pushEnabled: () => true,
  portalEnv: () => ({ siteUrl: "https://example.test" }),
}));
vi.spyOn(console, "error").mockImplementation(() => {});

const account = await import("../account/actions");
const birthdays = await import("../birthdays/actions");
const push = await import("../push/actions");

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};
const SUBSCRIPTION = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "x".repeat(87), auth: "y".repeat(22) } };

afterEach(() => vi.clearAllMocks());

describe("actions refuse while viewing", () => {
  const cases: [string, () => Promise<unknown>, unknown][] = [
    ["updateProfile", () => account.updateProfile(form({ fullName: "Celine Robinson" })), READ_ONLY],
    ["rotateCalendarFeedToken", () => account.rotateCalendarFeedToken(), READ_ONLY],
    ["setFeedMinistries", () => account.setFeedMinistries([]), READ_ONLY],
    ["setShowOnline", () => account.setShowOnline(true), READ_ONLY],
    ["setFeedBirthdays", () => account.setFeedBirthdays(true), READ_ONLY],
    ["saveMyDetails", () => birthdays.saveMyDetails(form({ preferredName: "Cee" })), READ_ONLY],
    ["savePushSubscription", () => push.savePushSubscription(SUBSCRIPTION), READ_ONLY],
    ["forgetPushDevice", () => push.forgetPushDevice(SUBSCRIPTION), READ_ONLY],
    ["removePushDevice", () => push.removePushDevice({ id: T }), READ_ONLY],
    ["setPushPref", () => push.setPushPref({ category: "updates", on: false }), READ_ONLY],
    ["sendTestPush", () => push.sendTestPush(), READ_ONLY],
    ["touchPushDevice", () => push.touchPushDevice({ endpoint: SUBSCRIPTION.endpoint }), { ok: false }],
    ["loadMyBadge", () => push.loadMyBadge(), null],
  ];

  it.each(cases)("%s returns the read-only result and makes no client call", async (_name, act, expected) => {
    expect(await act()).toEqual(expected);
    expect(createPortalServerClient).not.toHaveBeenCalled();
  });
});

describe("readOnlyRefusal", () => {
  it("is null when not viewing, the read-only result when viewing", async () => {
    const { readOnlyRefusal } = await import("./viewer");
    expect(readOnlyRefusal(null)).toBeNull();
    expect(readOnlyRefusal({ uid: T, realUid: T, viewingAs: null })).toBeNull();
    expect(readOnlyRefusal(VIEWING)).toEqual(READ_ONLY);
  });
});
