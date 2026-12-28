import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const verifyOtp = vi.fn();
const notifyAdminsOfSignup = vi.fn();

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({ auth: { verifyOtp } }),
}));
vi.mock("@/lib/portal/auth/notify-admins", () => ({ notifyAdminsOfSignup }));
let viewingAs: { firstName: string } | null = null;
vi.mock("@/lib/portal/view-as/viewer", () => ({
  getPortalViewer: async () => ({ uid: "u0", realUid: "u0", viewingAs }),
  readOnlyRefusal: (v: { viewingAs: unknown } | null) => (v?.viewingAs ? { ok: false, error: "read-only" } : null),
}));
const nudgePushDrain = vi.fn();
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain }));

const { GET } = await import("./route");

const get = (query: string) => GET(new NextRequest(`https://kclcministries.org/portal/auth/confirm${query}`));
const location = (res: Response) => new URL(res.headers.get("location") ?? "").pathname + new URL(res.headers.get("location") ?? "").search;

describe("GET /portal/auth/confirm", () => {
  beforeEach(() => {
    verifyOtp.mockReset();
    notifyAdminsOfSignup.mockReset();
    viewingAs = null;
    nudgePushDrain.mockReset();
    verifyOtp.mockResolvedValue({ data: { user: { id: "u1" }, session: {} }, error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(["", "?type=signup", "?token_hash=abc", "?token_hash=abc&type=sms", "?token_hash=abc&type=email_change", "?token_hash=abc&type=SIGNUP"])(
    "rejects %s without calling Supabase",
    async (query) => {
      const res = await get(query);
      expect(location(res)).toBe("/portal/sign-in?error=1");
      expect(verifyOtp).not.toHaveBeenCalled();
    },
  );

  it("sends a confirmed sign-up to pending and emails the admins", async () => {
    const res = await get("?token_hash=abc&type=signup");
    expect(verifyOtp).toHaveBeenCalledWith({ type: "signup", token_hash: "abc" });
    expect(location(res)).toBe("/portal/pending");
    expect(notifyAdminsOfSignup).toHaveBeenCalledWith("u1");
  });

  it("still confirms a sign-up opened while viewing as someone, without emailing the admins", async () => {
    viewingAs = { firstName: "Celine" };
    const res = await get("?token_hash=abc&type=signup");
    expect(verifyOtp).toHaveBeenCalledWith({ type: "signup", token_hash: "abc" });
    expect(location(res)).toBe("/portal/pending");
    expect(notifyAdminsOfSignup).not.toHaveBeenCalled();
  });

  it("nudges the alert drain once for a confirmed sign-up only", async () => {
    await get("?token_hash=abc&type=signup");
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
    nudgePushDrain.mockClear();
    for (const type of ["recovery", "invite", "magiclink", "email"]) await get(`?token_hash=abc&type=${type}`);
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("never nudges when verification fails", async () => {
    verifyOtp.mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
    await get("?token_hash=abc&type=signup");
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("still redirects to pending when the nudge throws", async () => {
    nudgePushDrain.mockImplementation(() => {
      throw new Error("boom");
    });
    expect(location(await get("?token_hash=abc&type=signup"))).toBe("/portal/pending");
  });

  it("still redirects to pending when the admin email fails", async () => {
    notifyAdminsOfSignup.mockRejectedValue(new Error("boom"));
    const res = await get("?token_hash=abc&type=signup");
    expect(location(res)).toBe("/portal/pending");
  });

  it("sends recovery to the reset page without emailing admins", async () => {
    const res = await get("?token_hash=abc&type=recovery");
    expect(location(res)).toBe("/portal/reset");
    expect(notifyAdminsOfSignup).not.toHaveBeenCalled();
  });

  it("sends a magic link to a safe next path", async () => {
    expect(location(await get("?token_hash=abc&type=magiclink&next=%2Fportal%2Ffiles"))).toBe("/portal/files");
    expect(location(await get("?token_hash=abc&type=email&next=https%3A%2F%2Fevil.example"))).toBe("/portal");
    expect(notifyAdminsOfSignup).not.toHaveBeenCalled();
  });

  it("sends a failed verification to sign-in with an error", async () => {
    verifyOtp.mockResolvedValue({ data: { user: null, session: null }, error: { code: "otp_expired" } });
    expect(location(await get("?token_hash=abc&type=signup"))).toBe("/portal/sign-in?error=1");
    expect(notifyAdminsOfSignup).not.toHaveBeenCalled();
  });
});
