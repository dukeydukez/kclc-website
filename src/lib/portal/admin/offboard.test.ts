import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checklistItems } from "./offboard-checklist";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };

const rpc = vi.fn();
const getUser = vi.fn();
const from = vi.fn();
vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from,
    schema: (name: string) => ({ rpc: (fn: string, args?: unknown) => rpc(name, fn, args) }),
  }),
}));

const updateUserById = vi.fn();
const createPortalAdminClient = vi.fn(() => ({ auth: { admin: { updateUserById } } }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { offboardPerson, retryOffboardBan } = await import("./offboard");
const { PENDING_OFFBOARD_DB_MESSAGE } = await import("./schema");

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const THEO = "44444444-4444-4444-8444-444444444444";
const YOUTH = "22222222-2222-4222-8222-222222222222";

const DETAIL = {
  successor: null,
  memberships_removed: [{ ministry_id: YOUTH, role: "lead" }],
  ministries_without_lead: [YOUTH],
  events_reassigned: [],
  events_unowned: [],
  already_suspended: false,
};

let isAdmin = true;
let aal2 = true;
let offboardResult: RpcResult = { data: DETAIL, error: null };
let revokeResult: RpcResult = { data: true, error: null };

// Reads the retry makes: profiles (status) and audit_log (an offboard row).
let tableRows: Record<string, unknown> = {};
function table(name: string) {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "order", "limit"]) chain[op] = () => chain;
  chain.maybeSingle = () => Promise.resolve({ data: tableRows[name] ?? null, error: null });
  return chain;
}

const called = (fn: string) => rpc.mock.calls.filter((c) => c[1] === fn);
const order = () => rpc.mock.calls.map((c) => c[1]);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  isAdmin = true;
  aal2 = true;
  offboardResult = { data: DETAIL, error: null };
  revokeResult = { data: true, error: null };
  getUser.mockReset().mockResolvedValue({ data: { user: { id: ME } }, error: null });
  // Someone approved and never offboarded; the retry tests start from an offboarded person.
  tableRows = { profiles: { status: "approved" }, audit_log: null };
  from.mockReset().mockImplementation((name: string) => table(name));
  rpc.mockReset().mockImplementation(async (_schema: string, fn: string) => {
    // Offboarding is people management: the gate is can_manage_people (super admin).
    if (fn === "can_manage_people") return { data: isAdmin, error: null };
    if (fn === "session_aal2") return { data: aal2, error: null };
    if (fn === "offboard_person") return offboardResult;
    if (fn === "revoke_calendar_feed") return revokeResult;
    if (fn === "log_admin_action") return { data: 1, error: null };
    return { data: null, error: { message: "unexpected" } };
  });
  updateUserById.mockReset().mockResolvedValue({ data: { user: {} }, error: null });
  createPortalAdminClient.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("offboardPerson refusals", () => {
  it.each([
    ["anyone but a super admin", () => { isAdmin = false; }, OTHER, "Only a super admin can do that."],
    ["an admin at aal1", () => { aal2 = false; }, OTHER, "Turn on two-step sign-in for your account before using this action."],
    ["the admin’s own id", () => {}, ME, "You can’t offboard yourself."],
  ])("refuses %s and never calls the RPC", async (_name, setup, id, error) => {
    setup();
    expect(await offboardPerson({ profileId: id, successorId: null })).toEqual({ ok: false, error });
    expect(called("offboard_person")).toEqual([]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("refuses a bad id or a successor who is the person being offboarded", async () => {
    expect(await offboardPerson({ profileId: "nope", successorId: null })).toMatchObject({ ok: false });
    expect(await offboardPerson({ profileId: OTHER, successorId: OTHER })).toEqual({
      ok: false,
      error: "Choose someone else to take over their events.",
    });
    expect(called("offboard_person")).toEqual([]);
  });

  it.each([
    ["22023", "We couldn’t find that person."],
    ["42501", "Only a super admin with two-step sign-in can offboard someone, and never their own account."],
    ["23514", "You’re the last super admin. Make someone else a super admin first."],
    ["XX000", "Something went wrong. Please try again."],
  ])("maps database error %s to a friendly message and doesn't ban", async (code, error) => {
    offboardResult = { data: null, error: { code } };
    expect(await offboardPerson({ profileId: OTHER, successorId: null })).toEqual({ ok: false, error });
    expect(updateUserById).not.toHaveBeenCalled();
    expect(called("revoke_calendar_feed")).toEqual([]);
  });
});

describe("offboardPerson and pending applicants", () => {
  const PENDING = "Someone waiting for approval can’t be offboarded. Decline them on Approvals instead.";

  it("refuses a pending applicant and never calls the RPC or bans", async () => {
    tableRows = { profiles: { status: "pending" }, audit_log: null };
    expect(await offboardPerson({ profileId: OTHER, successorId: null })).toEqual({ ok: false, error: PENDING });
    expect(called("offboard_person")).toEqual([]);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("maps the database's own pending refusal (42501 with its message) to the same copy, ahead of the generic 42501", async () => {
    offboardResult = { data: null, error: { code: "42501", message: PENDING_OFFBOARD_DB_MESSAGE } };
    expect(await offboardPerson({ profileId: OTHER, successorId: null })).toEqual({ ok: false, error: PENDING });
    expect(updateUserById).not.toHaveBeenCalled();
  });
});

describe("offboardPerson second run", () => {
  it("refuses someone already suspended with an offboard row and never calls the RPC; the retry path stays retryOffboardBan", async () => {
    tableRows = { profiles: { status: "suspended" }, audit_log: { id: 7 } };
    const result = await offboardPerson({ profileId: OTHER, successorId: null });
    expect(result).toEqual({
      ok: false,
      error: "They’re already offboarded. If their sign-in is still open, use the retry on their checklist.",
    });
    expect(called("offboard_person")).toHaveLength(0);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("still offboards someone suspended another way (no offboard row yet)", async () => {
    tableRows = { profiles: { status: "suspended" }, audit_log: null };
    expect((await offboardPerson({ profileId: OTHER, successorId: null })).ok).toBe(true);
    expect(called("offboard_person")).toHaveLength(1);
  });

  it("refuses with the generic message when that check can't be read", async () => {
    from.mockImplementation(() => {
      const chain: Record<string, unknown> = {};
      for (const op of ["select", "eq", "order", "limit"]) chain[op] = () => chain;
      chain.maybeSingle = () => Promise.resolve({ data: null, error: { code: "500" } });
      return chain;
    });
    expect(await offboardPerson({ profileId: OTHER, successorId: null })).toEqual({ ok: false, error: "Something went wrong. Please try again." });
    expect(called("offboard_person")).toHaveLength(0);
  });
});

describe("offboardPerson", () => {
  it("runs the RPC as the admin, then bans, logs auth.ban and revokes the calendar feed", async () => {
    const result = await offboardPerson({ profileId: OTHER, successorId: THEO });
    expect(result).toMatchObject({ ok: true, banned: true, feedRevoked: true });
    expect(result.ok && result.summary.ministriesWithoutLead).toEqual([YOUTH]);
    expect(called("offboard_person")[0][2]).toEqual({ p_profile: OTHER, p_successor: THEO });
    expect(updateUserById).toHaveBeenCalledWith(OTHER, { ban_duration: "876000h" });
    expect(called("log_admin_action")[0][2]).toEqual({ p_action: "auth.ban", p_target: OTHER, p_detail: { ok: true } });
    expect(called("revoke_calendar_feed")[0][2]).toEqual({ p_profile: OTHER });
    expect(order().indexOf("offboard_person")).toBeLessThan(order().indexOf("log_admin_action"));
    expect(order().indexOf("log_admin_action")).toBeLessThan(order().indexOf("revoke_calendar_feed"));
  });

  it("leaves the successor out when there is none (the SQL default is null)", async () => {
    await offboardPerson({ profileId: OTHER, successorId: null });
    expect(called("offboard_person")[0][2]).toEqual({ p_profile: OTHER });
  });

  it("returns ok with banned false when the ban fails after the RPC, and the checklist asks to run it again", async () => {
    updateUserById.mockResolvedValue({ data: null, error: { code: "x" } });
    const result = await offboardPerson({ profileId: OTHER, successorId: null });
    expect(result).toMatchObject({ ok: true, banned: false });
    expect(called("log_admin_action")[0][2]).toMatchObject({ p_detail: { ok: false } });
    if (!result.ok) throw new Error("expected ok");
    const { toDo } = checklistItems(result.summary, { ministries: {}, events: {} }, { banned: result.banned });
    expect(toDo[0].text).toBe("We couldn’t block their sign-in. Select Offboard again to retry.");
  });

  it("treats a calendar feed revoke failure as non-fatal", async () => {
    revokeResult = { data: null, error: { code: "42501" } };
    expect(await offboardPerson({ profileId: OTHER, successorId: null })).toMatchObject({
      ok: true,
      banned: true,
      feedRevoked: null,
    });
  });

  it("reports no feed when there wasn't one to revoke", async () => {
    revokeResult = { data: false, error: null };
    expect(await offboardPerson({ profileId: OTHER, successorId: null })).toMatchObject({ ok: true, feedRevoked: false });
  });

  it("still bans when the summary can't be read, and says to refresh", async () => {
    offboardResult = { data: { nonsense: true }, error: null };
    expect(await offboardPerson({ profileId: OTHER, successorId: null })).toEqual({
      ok: false,
      error: "The offboarding ran, but we couldn’t read its summary. Refresh the page to see the checklist.",
    });
    expect(updateUserById).toHaveBeenCalledWith(OTHER, { ban_duration: "876000h" });
  });
});

describe("retryOffboardBan", () => {
  beforeEach(() => {
    tableRows = { profiles: { status: "suspended" }, audit_log: { id: 7 } };
  });

  it.each([
    ["anyone but a super admin", () => { isAdmin = false; }, OTHER, "Only a super admin can do that."],
    ["an admin at aal1", () => { aal2 = false; }, OTHER, "Turn on two-step sign-in for your account before using this action."],
    ["the admin’s own id", () => {}, ME, "You can’t offboard yourself."],
    ["a person who isn’t suspended", () => { tableRows.profiles = { status: "approved" }; }, OTHER, "Only someone already offboarded can have their sign-in block retried."],
    ["a person never offboarded", () => { tableRows.audit_log = null; }, OTHER, "Only someone already offboarded can have their sign-in block retried."],
    ["an unknown person", () => { tableRows.profiles = null; }, OTHER, "We couldn’t find that person."],
  ])("refuses %s without banning", async (_name, setup, id, error) => {
    setup();
    expect(await retryOffboardBan(id)).toEqual({ ok: false, error });
    expect(updateUserById).not.toHaveBeenCalled();
    expect(called("offboard_person")).toEqual([]);
  });

  it("bans, logs auth.ban and retries the feed, and never calls the RPC", async () => {
    expect(await retryOffboardBan(OTHER)).toEqual({ ok: true, banned: true, feedRevoked: true });
    expect(updateUserById).toHaveBeenCalledWith(OTHER, { ban_duration: "876000h" });
    expect(called("log_admin_action")[0][2]).toEqual({ p_action: "auth.ban", p_target: OTHER, p_detail: { ok: true } });
    expect(called("revoke_calendar_feed")).toHaveLength(1);
    expect(called("offboard_person")).toEqual([]);
  });

  it("reports a ban that fails again, and a feed failure doesn't stop it", async () => {
    updateUserById.mockResolvedValue({ data: null, error: { code: "x" } });
    revokeResult = { data: null, error: { code: "x" } };
    expect(await retryOffboardBan(OTHER)).toEqual({ ok: true, banned: false, feedRevoked: null });
    expect(called("offboard_person")).toEqual([]);
  });
});
