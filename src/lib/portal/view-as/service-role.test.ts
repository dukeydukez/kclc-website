import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { recordingClient } from "@/test/recordingClient";

// Review Focus 5. Paths that use the service role (RLS and triggers don't apply)
// and are started by a signed-in request refuse while a Super Admin is viewing
// as someone, before the admin client is built. Cron and token routes have no
// session, so they can't be reached as a viewer.

vi.mock("server-only", () => ({}));

const T = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const F = "22222222-2222-4222-8222-222222222222";
const READ_ONLY = "Read-only while viewing as Celine.";

type Mode = "viewing" | "not_viewing" | "unreadable";
let mode: Mode = "viewing";
let userError: unknown = null;
let signedOut = false;
const BASE_ROW = {
  status: "approved",
  church_role: "super_admin",
  mfa_required_from: null,
  details_answered_at: "2026-12-20T15:00:00Z",
  sensitive_member: false,
  viewing_as_id: null,
  viewing_as_name: null,
  viewing_as_role: null,
  viewing_as_ministries: null,
  viewing_as_mfa_enrolled: null,
  view_expires_at: null,
  view_lapsed: null,
};
const VIEW_ROW = { ...BASE_ROW, viewing_as_id: T, viewing_as_name: "Celine Robinson", viewing_as_role: "staff", viewing_as_ministries: [], viewing_as_mfa_enrolled: true, view_expires_at: "2026-12-27T18:30:00Z" };
const viewState = () =>
  mode === "unreadable" ? { data: null, error: { code: "XX000" } } : { data: [mode === "viewing" ? VIEW_ROW : BASE_ROW], error: null };
const adminClient = recordingClient({ authUid: null, tables: { profiles: { data: null, error: null } }, rpcs: { grant_sensitive_unlock: { data: "grant-1", error: null } } });
const createPortalAdminClient = vi.fn(() => adminClient.client);
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));
const createPortalServerClient = vi.fn(async () => ({
  auth: {
    getUser: async () => ({ data: { user: signedOut ? null : { id: A } }, error: userError }),
    verifyOtp: async () => ({ data: { user: { id: T } }, error: null }),
  },
  schema: () => ({ rpc: async () => viewState() }),
}));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient }));
const callerClient = {
  from: () => {
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { status: "confirmed", approved_by: A, owner_id: T }, error: null }) };
    return chain;
  },
  auth: {
    getClaims: async () => ({ data: { claims: { sub: A, session_id: "s1" } }, error: null }),
    mfa: {
      listFactors: async () => ({ data: { all: [{ id: "f1", factor_type: "totp", status: "verified" }] }, error: null }),
      challengeAndVerify: async () => ({ data: {}, error: null }),
    },
  },
  schema: () => ({ rpc: async () => ({ data: true, error: null }) }),
};
const fakeCaller = { supabase: callerClient, uid: A, leadership: true, admin: true, superAdmin: true };
vi.mock("@/lib/portal/calendar/session", () => ({
  calendarCaller: async () => fakeCaller,
  logCalendarFailure: vi.fn(),
}));
vi.mock("@/lib/portal/files/checks", async () => ({
  ...(await vi.importActual<typeof import("../files/checks")>("../files/checks")),
  allowed: async () => true,
}));
vi.mock("@/lib/portal/files/record", () => ({ isSensitiveFolder: async () => true }));
const nudgePushDrain = vi.fn();
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [] }) }));
vi.mock("@/lib/portal/env", async () => ({
  ...(await vi.importActual<typeof import("../env")>("../env")),
  pushEnabled: () => true,
  portalEnv: () => ({ siteUrl: "https://example.test", secretKey: "secret" }),
}));
vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});

const unlock = await import("../files/unlock");
const sign = await import("../files/sensitive-sign");
const confirm = await import("@/app/portal/auth/confirm/route");
const announce = await import("../updates/announce");
const push = await import("../push/actions");
const authAdmin = await import("../admin/auth-admin");
const owner = await import("../calendar/owner-contact");
const directory = await import("../directory/actions");
const digest = await import("../admin/digest-actions");

const SUBSCRIPTION = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "x".repeat(87), auth: "y".repeat(22) } };
const confirmRequest = () => new NextRequest("https://portal.test/portal/auth/confirm?type=signup&token_hash=abc123");

afterEach(() => {
  vi.clearAllMocks();
  mode = "viewing";
  userError = null;
  signedOut = false;
});

describe("each session-triggered service-role path refuses while viewing", () => {
  it("files/unlock.ts grant: unlockSensitiveFolder", async () => {
    const out = await unlock.unlockSensitiveFolder({ folderId: F, code: "123456" });
    expect(out).toMatchObject({ ok: false, message: READ_ONLY });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("files/sensitive-sign.ts: signSensitiveLink", async () => {
    const out = await sign.signSensitiveLink(fakeCaller as never, "folder/file.pdf", null);
    expect(out).toEqual({ ok: false, error: READ_ONLY });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("auth/notify-admins.ts: the confirm route skips the notify step and still redirects", async () => {
    const res = await confirm.GET(confirmRequest());
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location") ?? "").pathname).toBe("/portal/pending");
  });

  it("updates/announce.ts: announceChurchWide", async () => {
    const out = await announce.announceChurchWide({ id: F, title: "t", body: "b", authorName: null });
    expect(out).toEqual({ kind: "failed" });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("auth/throttle.ts allowPushSave: savePushSubscription (already refused by Task 4)", async () => {
    expect(await push.savePushSubscription(SUBSCRIPTION)).toEqual({ ok: false, error: READ_ONLY });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("admin/auth-admin.ts: setBan, isBanned and deleteAllFactors", async () => {
    expect(await authAdmin.setBan(T, authAdmin.BAN_FOREVER)).toBe(false);
    expect(await authAdmin.isBanned(T, Date.now())).toBeNull();
    expect(await authAdmin.deleteAllFactors(T)).toBeNull();
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("calendar/owner-contact.ts: decidedEventOwner", async () => {
    expect(await owner.decidedEventOwner(fakeCaller as never, F, "confirmed")).toBeNull();
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("directory/relay.ts: contactPerson", async () => {
    const out = await directory.contactPerson({ toProfileId: F, message: "Hello, can we talk this week?" });
    expect(out).toEqual({ ok: false, error: READ_ONLY });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("digest/live.ts manual send: sendDigestNow (already refused by Task 4)", async () => {
    expect(await digest.sendDigestNow({ weekStart: "2026-12-28" })).toEqual({ ok: false, error: READ_ONLY });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });
});

describe("guard: the same paths reach the admin client when not viewing", () => {
  it("guard: the unlock grant", async () => {
    mode = "not_viewing";
    const out = await unlock.unlockSensitiveFolder({ folderId: F, code: "123456" });
    expect(createPortalAdminClient).toHaveBeenCalled();
    expect(adminClient.calls.some((c) => c.target === "rpc:grant_sensitive_unlock")).toBe(true);
    expect(out).toMatchObject({ ok: true });
  });

  it("guard: decidedEventOwner", async () => {
    mode = "not_viewing";
    await owner.decidedEventOwner(fakeCaller as never, F, "confirmed");
    expect(createPortalAdminClient).toHaveBeenCalled();
  });

  it("guard: notifyAdminsOfSignup through the confirm route", async () => {
    mode = "not_viewing";
    await confirm.GET(confirmRequest());
    expect(createPortalAdminClient).toHaveBeenCalled();
  });
});

describe("a signed-in person whose view state can't be read is refused like a viewer", () => {
  const UNREADABLE = "We couldn’t confirm whose portal this is. Please try again.";

  it("unlock, signing, announce, auth-admin, owner contact, contact person and the confirm route", async () => {
    mode = "unreadable";
    expect(await unlock.unlockSensitiveFolder({ folderId: F, code: "123456" })).toMatchObject({ ok: false, message: UNREADABLE });
    expect(await sign.signSensitiveLink(fakeCaller as never, "folder/file.pdf", null)).toEqual({ ok: false, error: UNREADABLE });
    expect(await announce.announceChurchWide({ id: F, title: "t", body: "b", authorName: null })).toEqual({ kind: "failed" });
    expect(await authAdmin.setBan(T, authAdmin.BAN_FOREVER)).toBe(false);
    expect(await owner.decidedEventOwner(fakeCaller as never, F, "confirmed")).toBeNull();
    expect(await directory.contactPerson({ toProfileId: F, message: "Hello, can we talk this week?" })).toEqual({ ok: false, error: UNREADABLE });
    const res = await confirm.GET(confirmRequest());
    expect(res.status).toBe(307);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });
});

describe("an auth error is not a signed-out visitor", () => {
  it("getUser failing with a retryable fetch error is refused, not allowed", async () => {
    signedOut = true;
    userError = { __isAuthError: true, name: "AuthRetryableFetchError", message: "fetch failed" };
    const out = await directory.contactPerson({ toProfileId: F, message: "Hello, can we talk this week?" });
    expect(out).toEqual({ ok: false, error: "We couldn’t confirm whose portal this is. Please try again." });
    const res = await confirm.GET(confirmRequest());
    expect(res.status).toBe(307);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it.each([
    ["no error", null],
    ["a missing session", { __isAuthError: true, name: "AuthSessionMissingError", message: "Auth session missing!" }],
  ])("guard: a genuinely signed-out visitor (%s) still gets the confirm notify and drain", async (_label, err) => {
    signedOut = true;
    userError = err;
    await confirm.GET(confirmRequest());
    expect(createPortalAdminClient).toHaveBeenCalled();
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
  });
});
