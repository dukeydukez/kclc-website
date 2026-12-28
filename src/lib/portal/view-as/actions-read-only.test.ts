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

// The cookie client exists only for the notSelf case below, which switches the
// read-only layer off to test the guard behind it.
let sessionClient: unknown = null;
const createPortalServerClient = vi.fn(async () => {
  if (!sessionClient) throw new Error("no client while viewing");
  return sessionClient;
});
const createPortalAdminClient = vi.fn(() => {
  throw new Error("no service-role client while viewing");
});
let bypassReadOnly = false;
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));
vi.mock("@/lib/portal/view-as/viewer", async () => {
  const actual = await vi.importActual<typeof import("./viewer")>("./viewer");
  return {
    ...actual,
    getPortalViewer: async () => VIEWING,
    readOnlyRefusal: (v: PortalViewer | null) => (bypassReadOnly ? null : actual.readOnlyRefusal(v)),
  };
});
const setBan = vi.fn(async () => true);
const deleteAllFactors = vi.fn(async () => ({ deleted: 1, failed: 0 }));
vi.mock("@/lib/portal/admin/auth-admin", () => ({
  BAN_FOREVER: "876000h",
  setBan,
  deleteAllFactors,
  isBanned: vi.fn(async () => false),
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
const admin = await import("../admin/actions");
const content = await import("../admin/content-actions");
const offboard = await import("../admin/offboard");
const digest = await import("../admin/digest-actions");
const avatars = await import("../avatars/actions");

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};
const SUBSCRIPTION = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "x".repeat(87), auth: "y".repeat(22) } };

afterEach(() => {
  vi.clearAllMocks();
  sessionClient = null;
  bypassReadOnly = false;
});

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

const OTHER = "55555555-5555-4555-8555-555555555555";
const MINISTRY = "66666666-6666-4666-8666-666666666666";

describe("admin writes refuse while viewing", () => {
  const cases: [string, () => Promise<unknown>][] = [
    ["resetTwoFactor", () => admin.resetTwoFactor(OTHER)],
    ["reinstatePerson", () => admin.reinstatePerson(OTHER)],
    ["suspendPerson", () => admin.suspendPerson(OTHER)],
    ["setChurchRole", () => admin.setChurchRole(OTHER, "staff")],
    ["setMfaRequiredFrom", () => admin.setMfaRequiredFrom(OTHER, null)],
    ["approvePerson", () => admin.approvePerson({ profileId: OTHER, churchRole: "leadership", memberships: [] })],
    ["declinePerson", () => admin.declinePerson(OTHER)],
    ["setPlanApprover", () => admin.setPlanApprover(OTHER, true)],
    ["clearPreferredName", () => admin.clearPreferredName(OTHER)],
    ["setFolderSensitive", () => content.setFolderSensitive(MINISTRY, true)],
    ["removeMinistryMember", () => content.removeMinistryMember(MINISTRY, OTHER)],
    ["offboardPerson", () => offboard.offboardPerson({ profileId: OTHER, successorId: null })],
    ["retryOffboardBan", () => offboard.retryOffboardBan(OTHER)],
    ["removeAdminAvatar", () => avatars.removeAdminAvatar(OTHER)],
  ];

  it.each(cases)("%s returns the read-only result and makes no client or service-role call", async (_name, act) => {
    expect(await act()).toEqual(READ_ONLY);
    expect(createPortalServerClient).not.toHaveBeenCalled();
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(setBan).not.toHaveBeenCalled();
    expect(deleteAllFactors).not.toHaveBeenCalled();
  });

  it("sendDigestNow refuses before any client", async () => {
    expect(await digest.sendDigestNow({ weekStart: "2026-12-28" })).toEqual(READ_ONLY);
    expect(createPortalServerClient).not.toHaveBeenCalled();
  });
});

describe("notSelf compares against the real admin", () => {
  it("refuses the real admin's own id while viewing someone else, even with the read-only layer off", async () => {
    bypassReadOnly = true;
    // The viewed person is a super admin: the people gate passes as them.
    const rpc = vi.fn(async (fn: string) => ({ data: fn === "can_manage_people" ? true : null, error: null }));
    sessionClient = { schema: () => ({ rpc }), from: () => ({}) };
    expect(await admin.resetTwoFactor(A)).toEqual({ ok: false, error: "You can’t reset your own two-step sign-in. Ask another super admin." });
    expect(await offboard.retryOffboardBan(A)).toEqual({ ok: false, error: "You can’t offboard yourself." });
    expect(deleteAllFactors).not.toHaveBeenCalled();
    expect(setBan).not.toHaveBeenCalled();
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
