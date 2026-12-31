import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// No real email, ever.
const resendConstructed = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    constructor() {
      resendConstructed();
    }
  },
}));
const sendPortalEmail = vi.fn(async () => true);
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));

const UID = "11111111-1111-4111-8111-111111111111";
const REAL = "99999999-9999-4999-8999-999999999999";
const rpc = vi.fn(async (_fn: string, _args: unknown) => ({ data: null, error: null as unknown }));
const sessionOf = () => ({ uid: UID, realUid: REAL, supabase: { schema: (_s: string) => ({ rpc }) } });
let session: ReturnType<typeof sessionOf> | null = sessionOf();
let aal2 = true;
vi.mock("./guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./guard")>();
  return { ...actual, requireSuperAdmin: vi.fn(async () => session), requireAal2: vi.fn(async () => aal2), logFailure: vi.fn() };
});

const runWeeklyDigest = vi.fn();
vi.mock("@/lib/portal/digest/run", () => ({ runWeeklyDigest }));
const fakeDeps = { siteUrl: "https://kclcministries.org", onlyTo: null as string | null };
vi.mock("@/lib/portal/digest/live", () => ({ liveDigestDeps: () => fakeDeps }));

let viewing = false;
vi.mock("@/lib/portal/view-as/viewer", () => ({
  getPortalViewer: vi.fn(async () => null),
  readOnlyRefusal: () => null,
  serviceRoleRefusal: vi.fn(async () => (viewing ? { ok: false, error: "Read-only while viewing as Celine." } : null)),
}));

const insert = vi.fn(async (_row: unknown) => ({ error: null as unknown }));
const from = vi.fn((_t: string) => ({ insert }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient: () => ({ from }) }));

const { sendDigestNow } = await import("./digest-actions");

// 9:30 AM EDT on Monday, March 15, 2027: past the 7 AM window.
const NOW = new Date("2027-03-15T13:30:00Z");
const WEEK = "2027-03-15";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("PORTAL_DIGEST_ENABLED", "true");
  vi.stubEnv("PORTAL_DIGEST_ALERT_EMAIL", "");
  session = sessionOf();
  aal2 = true;
  viewing = false;
  fakeDeps.onlyTo = null;
  vi.clearAllMocks();
  runWeeklyDigest.mockResolvedValue({ status: "sent", sent: 12, failed: 0, skipped: 3 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  expect(resendConstructed).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sendDigestNow", () => {
  it("refuses bad input, anyone but a super admin, and super admins without aal2 before touching the digest", async () => {
    expect(await sendDigestNow({ weekStart: "March 15" })).toMatchObject({ ok: false });
    expect(await sendDigestNow(null)).toMatchObject({ ok: false });
    session = null;
    expect(await sendDigestNow({ weekStart: WEEK })).toEqual({ ok: false, error: "Only a super admin can do that." });
    session = sessionOf();
    aal2 = false;
    expect(await sendDigestNow({ weekStart: WEEK })).toMatchObject({ ok: false, error: expect.stringMatching(/two-step/) });
    expect(runWeeklyDigest).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses when the digest is switched off", async () => {
    vi.stubEnv("PORTAL_DIGEST_ENABLED", "");
    expect(await sendDigestNow({ weekStart: WEEK })).toEqual({ ok: false, error: "The digest is switched off." });
    expect(runWeeklyDigest).not.toHaveBeenCalled();
  });

  it("refuses a page from an earlier week", async () => {
    expect(await sendDigestNow({ weekStart: "2027-03-08" })).toMatchObject({ ok: false, error: expect.stringMatching(/Refresh/) });
    expect(runWeeklyDigest).not.toHaveBeenCalled();
  });

  it("is the one path that forces: it runs this week's digest past the clock, and audits the counts", async () => {
    const result = await sendDigestNow({ weekStart: WEEK });
    expect(runWeeklyDigest).toHaveBeenCalledWith(NOW, fakeDeps, { force: true });
    expect(result).toEqual({ ok: true, message: "This week’s digest went to 12 people." });
    // Through the service role (20261231000100), actor from the verified session. Never log_admin_event.
    expect(rpc).not.toHaveBeenCalledWith("log_admin_event", expect.anything());
    expect(from).toHaveBeenCalledWith("audit_log");
    expect(insert).toHaveBeenCalledWith({
      actor_id: REAL,
      action: "digest.manual_send",
      target_type: "digest",
      target_id: null,
      detail: { week: WEEK, status: "sent", sent: 12, failed: 0, skipped: 3, test: false },
    });
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("the weekly claim still blocks a second send", async () => {
    runWeeklyDigest.mockResolvedValue({ status: "already-sent" });
    expect(await sendDigestNow({ weekStart: WEEK })).toEqual({ ok: false, error: "This week’s digest has already gone out." });
    expect(insert.mock.calls[0][0]).toMatchObject({ detail: { status: "already-sent", sent: 0, failed: 0, skipped: 0 } });
  });

  it("a failure or partial send alerts the alert address, and is reported", async () => {
    vi.stubEnv("PORTAL_DIGEST_ALERT_EMAIL", "alerts@example.org");
    runWeeklyDigest.mockResolvedValue({ status: "sent", sent: 10, failed: 2, skipped: 0 });
    expect(await sendDigestNow({ weekStart: WEEK })).toEqual({ ok: true, message: "This week’s digest went to 10 people. 2 couldn’t be sent." });
    expect(sendPortalEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "alerts@example.org", subject: "KCLC digest: 2 emails not sent for the week of March 15, 2027" }));

    runWeeklyDigest.mockResolvedValue({ status: "failed" });
    expect(await sendDigestNow({ weekStart: WEEK })).toEqual({ ok: false, error: "The digest couldn’t be sent. Wait 30 minutes and try again." });
    expect(sendPortalEmail).toHaveBeenCalledTimes(2);
  });

  it("test mode says where it went and audits test: true", async () => {
    fakeDeps.onlyTo = "dwayne@example.org";
    runWeeklyDigest.mockResolvedValue({ status: "sent", sent: 1, failed: 0, skipped: 0, test: true });
    expect(await sendDigestNow({ weekStart: WEEK })).toEqual({ ok: true, message: "Test mode: the digest went only to dwayne@example.org." });
    expect(insert.mock.calls[0][0]).toMatchObject({ detail: { test: true } });
  });

  it("an audit write failure is logged but doesn't hide that the emails went", async () => {
    insert.mockResolvedValueOnce({ error: { code: "42501" } });
    expect(await sendDigestNow({ weekStart: WEEK })).toMatchObject({ ok: true });
  });

  it("never writes the audit row through the service role while viewing as someone", async () => {
    viewing = true;
    expect(await sendDigestNow({ weekStart: WEEK })).toMatchObject({ ok: true });
    expect(from).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });
});
