import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { recordingClient } from "@/test/recordingClient";
import type { PortalViewer } from "./viewer";

// Review Focus 5. Paths that use the service role (RLS and triggers don't apply)
// and are started by a signed-in request refuse while a Super Admin is viewing
// as someone, before the admin client is built. Cron and token routes have no
// session, so they can't be reached as a viewer.

vi.mock("server-only", () => ({}));

const T = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const F = "22222222-2222-4222-8222-222222222222";
const VIEWING: PortalViewer = {
  uid: T,
  realUid: A,
  viewingAs: { id: T, name: "Celine Robinson", firstName: "Celine", role: "staff", ministries: [], expiresAt: "2026-12-27T18:30:00Z", mfaEnrolled: true },
};
const NOT_VIEWING: PortalViewer = { uid: A, realUid: A, viewingAs: null };
const READ_ONLY = "Read-only while viewing as Celine.";

let viewing = true;
const adminClient = recordingClient({ authUid: null, tables: { profiles: { data: null, error: null } }, rpcs: { grant_sensitive_unlock: { data: "grant-1", error: null } } });
const createPortalAdminClient = vi.fn(() => adminClient.client);
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));
const createPortalServerClient = vi.fn(async () => ({
  auth: { verifyOtp: async () => ({ data: { user: { id: T } }, error: null }) },
}));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient }));
vi.mock("@/lib/portal/view-as/viewer", async () => {
  const actual = await vi.importActual<typeof import("./viewer")>("./viewer");
  return { ...actual, getPortalViewer: async () => (viewing ? VIEWING : NOT_VIEWING) };
});
const callerClient = {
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
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain: vi.fn() }));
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
  viewing = true;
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
    viewing = false;
    const out = await unlock.unlockSensitiveFolder({ folderId: F, code: "123456" });
    expect(createPortalAdminClient).toHaveBeenCalled();
    expect(adminClient.calls.some((c) => c.target === "rpc:grant_sensitive_unlock")).toBe(true);
    expect(out).toMatchObject({ ok: true });
  });

  it("guard: notifyAdminsOfSignup through the confirm route", async () => {
    viewing = false;
    await confirm.GET(confirmRequest());
    expect(createPortalAdminClient).toHaveBeenCalled();
  });
});
