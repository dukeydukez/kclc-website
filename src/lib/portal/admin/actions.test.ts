import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Result = { data?: unknown; error: { code?: string; message?: string } | null; count?: number | null };
type Call = { table: string; op: string; args: unknown[] };

// Chainable stand-in for the query builder. Each awaited chain resolves with the
// next queued result for "<table>.<first op>".
let calls: Call[] = [];
let results: Record<string, Result[]> = {};
const rpc = vi.fn();
const getUser = vi.fn();

function builder(table: string) {
  let key = "";
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "insert", "upsert", "update", "delete", "eq", "in", "order", "limit", "maybeSingle", "single"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      if (!key) key = `${table}.${op}`;
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(results[key]?.shift() ?? { data: null, error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from: (table: string) => builder(table),
    schema: (name: string) => ({ rpc: (fn: string, args?: unknown) => rpc(name, fn, args) }),
  }),
}));

let sessionAal2 = true;
const updateUserById = vi.fn();
const getUserById = vi.fn();
const listFactors = vi.fn();
const deleteFactor = vi.fn();
const createPortalAdminClient = vi.fn(() => ({
  auth: { admin: { updateUserById, getUserById, mfa: { listFactors, deleteFactor } } },
}));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const sendPortalEmail = vi.fn();
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));

const actions = await import("./actions");
const {
  approvePerson,
  declinePerson,
  suspendPerson,
  reinstatePerson,
  setChurchRole,
  setMfaRequiredFrom,
  resetTwoFactor,
  setPlanApprover,
  setMinistryWritesPlan,
  clearPreferredName,
} = actions;

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const MIN = "22222222-2222-4222-8222-222222222222";

const rpcCalls = (fn: string) => rpc.mock.calls.filter((c) => c[1] === fn);
const tableCalls = () => calls.filter((c) => c.table !== "");
const updates = (table: string) => calls.filter((c) => c.table === table && c.op === "update");

type TargetOver = Partial<{
  id: string;
  status: string;
  church_role: string;
  mfa_required_from: string | null;
  approved_at: string | null;
}>;
function target(over: TargetOver = {}) {
  return {
    id: OTHER,
    full_name: "Odette Fraser",
    status: "approved",
    church_role: "staff",
    mfa_required_from: null,
    approved_at: "2026-12-01T15:00:00Z",
    ...over,
  };
}

/** Queue the profile read, then (optionally) the admin count, then the update. */
let facts: unknown[] = [];

function queueProfiles(t: ReturnType<typeof target>, opts: { adminCount?: number; updated?: boolean } = {}) {
  results["profiles.select"] = [{ data: t, error: null }];
  // readTarget takes the two-step date and approval stamp from portal.admin_profile_facts.
  facts = [{ id: t.id, mfa_required_from: t.mfa_required_from, approved_at: t.approved_at }];
  if (opts.adminCount !== undefined) results["profiles.select"].push({ data: null, error: null, count: opts.adminCount });
  results["profiles.update"] = [{ data: opts.updated === false ? [] : [{ id: t.id }], error: null }];
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  calls = [];
  results = {};
  facts = [];
  getUser.mockReset().mockResolvedValue({ data: { user: { id: ME } }, error: null });
  rpc.mockReset().mockImplementation(async (_schema: string, fn: string) => {
    if (fn === "can_manage_people") return { data: true, error: null };
    if (fn === "session_aal2") return { data: sessionAal2, error: null };
    if (fn === "admin_profile_facts") return { data: facts, error: null };
    if (fn === "profile_contact") return { data: [{ email: "odette@example.com", phone: null }], error: null };
    return { data: 1, error: null };
  });
  sessionAal2 = true;
  updateUserById.mockReset().mockResolvedValue({ data: { user: {} }, error: null });
  getUserById.mockReset().mockResolvedValue({ data: { user: { id: OTHER } }, error: null });
  listFactors.mockReset().mockResolvedValue({ data: { factors: [] }, error: null });
  deleteFactor.mockReset().mockResolvedValue({ data: {}, error: null });
  createPortalAdminClient.mockClear();
  sendPortalEmail.mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("super admin gate", () => {
  const everyAction: [string, () => Promise<unknown>][] = [
    ["approvePerson", () => approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })],
    ["declinePerson", () => declinePerson(OTHER)],
    ["suspendPerson", () => suspendPerson(OTHER)],
    ["reinstatePerson", () => reinstatePerson(OTHER)],
    ["setChurchRole", () => setChurchRole(OTHER, "leadership")],
    ["setMfaRequiredFrom", () => setMfaRequiredFrom(OTHER, "2027-01-08")],
    ["resetTwoFactor", () => resetTwoFactor(OTHER)],
  ];

  it.each(everyAction)("%s refuses anyone but a super admin (a content admin included) before any table or Auth call", async (_name, run) => {
    // A content admin passes can_administer but not can_manage_people.
    rpc.mockImplementation(async (_schema: string, fn: string) => ({ data: fn === "can_administer", error: null }));
    expect(await run()).toMatchObject({ ok: false, error: "Only a super admin can do that." });
    expect(tableCalls()).toEqual([]);
    expect(rpc.mock.calls.map((c) => c[1])).toEqual(["can_manage_people"]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("refuses when the gate itself errors", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect(await suspendPerson(OTHER)).toMatchObject({ ok: false });
    expect(tableCalls()).toEqual([]);
  });

  it("refuses a signed-out caller without asking the database", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await suspendPerson(OTHER)).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("validates input before the gate", async () => {
    expect(await setChurchRole(OTHER, "owner" as never)).toMatchObject({ ok: false });
    expect(await suspendPerson("not-a-uuid")).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("last-super-admin guard", () => {
  it("a super admin can't suspend themselves", async () => {
    expect(await suspendPerson(ME)).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("the last super admin can't demote themselves, not even to admin", async () => {
    queueProfiles(target({ id: ME, church_role: "super_admin" }), { adminCount: 1 });
    const result = await setChurchRole(ME, "admin");
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toMatch(/last super admin/i);
    expect(updates("profiles")).toEqual([]);
  });

  it("a super admin can demote themselves when another super admin remains", async () => {
    queueProfiles(target({ id: ME, church_role: "super_admin", mfa_required_from: "2026-12-01" }), { adminCount: 2 });
    expect(await setChurchRole(ME, "leadership")).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ church_role: "leadership" });
  });

  it("doesn't count admins: demoting a content admin needs no count", async () => {
    queueProfiles(target({ church_role: "admin", mfa_required_from: "2026-12-01" }));
    expect(await setChurchRole(OTHER, "staff")).toMatchObject({ ok: true });
    const counted = calls.filter((c) => c.op === "select" && JSON.stringify(c.args).includes('"count":"exact"'));
    expect(counted).toEqual([]);
  });

  it("lets a super admin grant super admin", async () => {
    queueProfiles(target({ church_role: "staff" }));
    expect(await setChurchRole(OTHER, "super_admin")).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toMatchObject({ church_role: "super_admin" });
  });

  it("refuses to demote a super admin when the count can't be read", async () => {
    results["profiles.select"] = [
      { data: target({ church_role: "super_admin" }), error: null },
      { data: null, error: { code: "500" }, count: null },
    ];
    expect(await setChurchRole(OTHER, "staff")).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });
});

describe("suspendPerson", () => {
  it("sets the status through the session client, then bans through Auth and audits it", async () => {
    queueProfiles(target());
    expect(await suspendPerson(OTHER)).toMatchObject({ ok: true });

    expect(updates("profiles")[0].args[0]).toEqual({ status: "suspended" });
    expect(updateUserById).toHaveBeenCalledWith(OTHER, { ban_duration: "876000h" });
    expect(rpcCalls("log_admin_action")[0][2]).toEqual({ p_action: "auth.ban", p_target: OTHER, p_detail: { ok: true } });
  });

  it("reports a failed ban instead of claiming success, and leaves the status suspended", async () => {
    queueProfiles(target());
    updateUserById.mockResolvedValue({ data: null, error: { code: "unexpected_failure", message: "boom" } });

    const result = await suspendPerson(OTHER);

    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toMatch(/suspended/i);
    expect(JSON.stringify(result)).not.toContain("boom");
    expect(updates("profiles")).toHaveLength(1);
    expect(rpcCalls("log_admin_action")[0][2]).toMatchObject({ p_action: "auth.ban", p_detail: { ok: false } });
  });

  it("doesn't ban when the status update changed nothing", async () => {
    queueProfiles(target(), { updated: false });
    expect(await suspendPerson(OTHER)).toMatchObject({ ok: false });
    expect(updateUserById).not.toHaveBeenCalled();
  });
});

describe("reinstatePerson", () => {
  it("lifts the ban first, then approves", async () => {
    queueProfiles(target({ status: "suspended" }));
    expect(await reinstatePerson(OTHER)).toMatchObject({ ok: true });
    expect(updateUserById).toHaveBeenCalledWith(OTHER, { ban_duration: "none" });
    expect(updates("profiles")[0].args[0]).toEqual({ status: "approved" });
  });

  it("tells the admin to add memberships back", async () => {
    queueProfiles(target({ status: "suspended" }));
    expect(await reinstatePerson(OTHER)).toEqual({
      ok: true,
      message: "Odette Fraser is reinstated. Add them back to their ministries from People.",
    });
  });

  it("keeps them suspended when the unban fails", async () => {
    queueProfiles(target({ status: "suspended" }));
    updateUserById.mockResolvedValue({ data: null, error: { code: "x" } });
    expect(await reinstatePerson(OTHER)).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });
});

describe("resetTwoFactor", () => {
  it("refuses the caller's own account without touching Auth", async () => {
    expect(await resetTwoFactor(ME)).toMatchObject({ ok: false });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(listFactors).not.toHaveBeenCalled();
  });

  it("refuses a pending applicant: nothing to reset, and Auth is never touched", async () => {
    queueProfiles(target({ status: "pending" }));
    expect(await resetTwoFactor(OTHER)).toEqual({
      ok: false,
      error: "Someone waiting for approval has no two-step sign-in to reset. Approve or decline them first.",
    });
    expect(listFactors).not.toHaveBeenCalled();
    expect(deleteFactor).not.toHaveBeenCalled();
    expect(rpcCalls("log_admin_action")).toEqual([]);
  });

  it("deletes every factor for someone else and audits the count", async () => {
    queueProfiles(target());
    listFactors.mockResolvedValue({ data: { factors: [{ id: "f1" }, { id: "f2" }] }, error: null });
    expect(await resetTwoFactor(OTHER)).toMatchObject({ ok: true });
    expect(deleteFactor.mock.calls).toEqual([[{ id: "f1", userId: OTHER }], [{ id: "f2", userId: OTHER }]]);
    expect(rpcCalls("log_admin_action")[0][2]).toEqual({
      p_action: "auth.mfa_reset",
      p_target: OTHER,
      p_detail: { deleted: 2, failed: 0 },
    });
  });
});

describe("approvePerson", () => {
  it("adds memberships, approves, defaults the two-factor date for leadership and emails them", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 3), toFake: ["Date"] });
    queueProfiles(target({ status: "pending" }));
    results["ministry_members.upsert"] = [{ data: null, error: null }];

    const result = await approvePerson({
      profileId: OTHER,
      churchRole: "leadership",
      memberships: [{ ministryId: MIN, role: "lead" }],
    });
    vi.useRealTimers();

    expect(result).toMatchObject({ ok: true });
    const upsert = calls.find((c) => c.op === "upsert");
    expect(upsert?.args[0]).toEqual([{ ministry_id: MIN, profile_id: OTHER, role: "lead" }]);
    expect(updates("profiles")[0].args[0]).toEqual({
      status: "approved",
      church_role: "leadership",
      mfa_required_from: "2026-12-20",
    });
    expect(sendPortalEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "odette@example.com" }));
    expect(rpcCalls("log_admin_action")[0][2]).toMatchObject({ p_action: "email.approved", p_detail: { sent: true } });
  });

  it("still approves when the email fails, and says so", async () => {
    queueProfiles(target({ status: "pending" }));
    sendPortalEmail.mockResolvedValue(false);
    const result = await approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] });
    expect(result).toMatchObject({ ok: true });
    expect(JSON.stringify(result)).toMatch(/email/i);
    expect(updates("profiles")).toHaveLength(1);
  });

  it("only approves someone who is waiting", async () => {
    queueProfiles(target({ status: "suspended" }));
    expect(await approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });
});

describe("declinePerson", () => {
  it("declines a pending person and sends the decline email", async () => {
    queueProfiles(target({ status: "pending" }));
    expect(await declinePerson(OTHER)).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ status: "declined" });
    expect(sendPortalEmail).toHaveBeenCalledTimes(1);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("can't decline yourself", async () => {
    expect(await declinePerson(ME)).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });
});

describe("setMfaRequiredFrom", () => {
  it("writes the date through the session client", async () => {
    queueProfiles(target({ church_role: "staff" }));
    expect(await setMfaRequiredFrom(OTHER, "2027-01-08")).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ mfa_required_from: "2027-01-08" });
  });

  it("rejects a date that doesn't exist", async () => {
    expect(await setMfaRequiredFrom(OTHER, "2027-02-30")).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });
});

const AAL2_COPY = "Turn on two-step sign-in for your account before using this action.";

describe("service-role actions need the caller at aal2", () => {
  const guarded: [string, () => Promise<unknown>, string][] = [
    ["suspendPerson", () => suspendPerson(OTHER), "approved"],
    ["reinstatePerson", () => reinstatePerson(OTHER), "suspended"],
    ["resetTwoFactor", () => resetTwoFactor(OTHER), "approved"],
  ];

  it.each(guarded)("%s is refused at aal1 before any change", async (_name, run, status) => {
    sessionAal2 = false;
    queueProfiles(target({ status }));
    expect(await run()).toEqual({ ok: false, error: AAL2_COPY });
    expect(updates("profiles")).toEqual([]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it.each(guarded)("%s goes ahead at aal2", async (_name, run, status) => {
    queueProfiles(target({ status }));
    expect(await run()).toMatchObject({ ok: true });
    expect(rpcCalls("session_aal2")).toHaveLength(1);
  });

  it("approvals and role changes still work at aal1", async () => {
    sessionAal2 = false;
    queueProfiles(target({ status: "pending" }));
    expect(await approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })).toMatchObject({ ok: true });
    calls = [];
    queueProfiles(target({ church_role: "member" }));
    expect(await setChurchRole(OTHER, "staff")).toMatchObject({ ok: true });
    expect(rpcCalls("session_aal2")).toEqual([]);
  });

  it.each(["admin", "leadership"] as const)("approving someone as %s is refused at aal1 before any change", async (role) => {
    sessionAal2 = false;
    queueProfiles(target({ status: "pending" }));
    expect(await approvePerson({ profileId: OTHER, churchRole: role, memberships: [{ ministryId: MIN, role: "lead" }] })).toEqual({
      ok: false,
      error: AAL2_COPY,
    });
    expect(calls.filter((c) => c.op === "upsert" || c.op === "update")).toEqual([]);
  });

  it.each(["admin", "leadership"] as const)("making someone %s is refused at aal1 and allowed at aal2", async (role) => {
    sessionAal2 = false;
    queueProfiles(target({ church_role: "staff" }));
    expect(await setChurchRole(OTHER, role)).toEqual({ ok: false, error: AAL2_COPY });
    expect(updates("profiles")).toEqual([]);

    sessionAal2 = true;
    calls = [];
    queueProfiles(target({ church_role: "staff" }));
    expect(await setChurchRole(OTHER, role)).toMatchObject({ ok: true });
  });
});

describe("setMfaRequiredFrom limits", () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 13, 17), toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("refuses the caller's own date", async () => {
    expect(await setMfaRequiredFrom(ME, "2026-12-14")).toMatchObject({ ok: false });
    expect(tableCalls()).toEqual([]);
  });

  it("refuses clearing an admin's or leader's date", async () => {
    queueProfiles(target({ church_role: "leadership", mfa_required_from: "2026-12-15" }));
    expect(await setMfaRequiredFrom(OTHER, null)).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });

  it("refuses moving a leader's date later", async () => {
    queueProfiles(target({ church_role: "admin", mfa_required_from: "2026-12-15" }));
    expect(await setMfaRequiredFrom(OTHER, "2027-03-01")).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });

  it("allows bringing a leader's date earlier", async () => {
    queueProfiles(target({ church_role: "leadership", mfa_required_from: "2027-01-10" }));
    expect(await setMfaRequiredFrom(OTHER, "2026-12-14")).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ mfa_required_from: "2026-12-14" });
  });

  it("lets staff dates be cleared", async () => {
    queueProfiles(target({ church_role: "staff", mfa_required_from: "2026-12-15" }));
    expect(await setMfaRequiredFrom(OTHER, null)).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ mfa_required_from: null });
  });

  it("caps a far-off date when promoting to leadership", async () => {
    queueProfiles(target({ church_role: "staff", mfa_required_from: "2099-01-01" }));
    expect(await setChurchRole(OTHER, "leadership")).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ church_role: "leadership", mfa_required_from: "2026-12-20" });
  });
});

describe("status transitions", () => {
  it("declines only from pending or approved", async () => {
    queueProfiles(target({ status: "suspended" }));
    expect(await declinePerson(OTHER)).toMatchObject({ ok: false });
    calls = [];
    queueProfiles(target({ status: "declined" }));
    expect(await declinePerson(OTHER)).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });

  it("reinstates only someone who was approved before", async () => {
    queueProfiles(target({ status: "suspended", approved_at: null }));
    expect(await reinstatePerson(OTHER)).toMatchObject({ ok: false });
    expect(updateUserById).not.toHaveBeenCalled();
    expect(updates("profiles")).toEqual([]);
  });

  it("refuses approving a declined person whose sign-in is still blocked", async () => {
    queueProfiles(target({ status: "declined" }));
    getUserById.mockResolvedValue({ data: { user: { id: OTHER, banned_until: "2126-01-01T00:00:00Z" } }, error: null });
    expect(await approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });

  it("refuses approving a declined person when the block can't be checked", async () => {
    queueProfiles(target({ status: "declined" }));
    getUserById.mockResolvedValue({ data: { user: null }, error: { code: "x" } });
    expect(await approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
  });

  it("approves a declined person who isn't blocked", async () => {
    queueProfiles(target({ status: "declined" }));
    expect(await approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })).toMatchObject({ ok: true });
    expect(getUserById).toHaveBeenCalledWith(OTHER);
  });

  it("never checks Auth when approving a pending person", async () => {
    queueProfiles(target({ status: "pending" }));
    await approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] });
    expect(getUserById).not.toHaveBeenCalled();
  });

  it("turns the database's last-admin refusal into plain copy", async () => {
    queueProfiles(target({ church_role: "super_admin" }), { adminCount: 3 });
    results["profiles.update"] = [{ data: null, error: { code: "23514", message: "There must always be at least one approved super admin." } }];
    const result = await setChurchRole(OTHER, "staff");
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toMatch(/last super admin/i);
  });
});

describe("target read (admin_profile_facts)", () => {
  it("takes the two-step date from admin_profile_facts, not the profiles row", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 13, 17), toFake: ["Date"] });
    queueProfiles(target({ church_role: "leadership", mfa_required_from: "2027-01-08" }));
    // Bringing the date earlier is allowed only because the facts say it was 2027-01-08.
    expect(await setMfaRequiredFrom(OTHER, "2027-01-02")).toMatchObject({ ok: true });
    vi.useRealTimers();
    expect(rpcCalls("admin_profile_facts")[0][2]).toEqual({ p_profile: OTHER });
  });

  it("fails closed when the facts come back empty", async () => {
    queueProfiles(target());
    facts = [];
    expect(await setChurchRole(OTHER, "leadership")).toEqual({ ok: false, error: "We couldn’t find that person." });
    expect(updates("profiles")).toEqual([]);
  });
});

describe("database two-step date refusal", () => {
  it("shows plain copy, never the raw database text", async () => {
    queueProfiles(target({ church_role: "staff" }));
    results["profiles.update"] = [
      { data: null, error: { code: "22023", message: "Two-step sign-in dates can only be brought forward for super admins, admins and leadership." } },
    ];
    expect(await setMfaRequiredFrom(OTHER, "2027-01-08")).toEqual({
      ok: false,
      error: "Two-step sign-in dates can only be brought forward for super admins, admins and leadership.",
    });
  });

  it("treats a refused own-row change as a generic failure", async () => {
    queueProfiles(target({ church_role: "leadership", mfa_required_from: "2026-12-20" }));
    results["profiles.update"] = [{ data: null, error: { code: "42501", message: "You can't change your own two-step sign-in date." } }];
    expect(await setChurchRole(OTHER, "staff")).toEqual({ ok: false, error: "Something went wrong. Please try again." });
  });
});

describe("plan switches", () => {
  /** A content admin: passes can_administer, not can_manage_people. */
  function asAdmin(opts: { aal2?: boolean; refusal?: { code: string; message: string } } = {}) {
    rpc.mockImplementation(async (_schema: string, fn: string) => {
      if (fn === "can_administer") return { data: true, error: null };
      if (fn === "session_aal2") return { data: opts.aal2 ?? true, error: null };
      if ((fn === "set_plan_approver" || fn === "set_ministry_writes_plan") && opts.refusal) return { data: null, error: opts.refusal };
      return { data: null, error: null };
    });
  }

  it("setPlanApprover goes through set_plan_approver as the admin's own session, never the admin client", async () => {
    asAdmin();
    expect(await setPlanApprover(OTHER, true)).toMatchObject({ ok: true });
    expect(rpcCalls("set_plan_approver")).toEqual([["portal", "set_plan_approver", { p_profile: OTHER, p_on: true }]]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(tableCalls()).toEqual([]);
  });

  it("setMinistryWritesPlan goes through set_ministry_writes_plan as the admin's own session", async () => {
    asAdmin();
    expect(await setMinistryWritesPlan(MIN, false)).toMatchObject({ ok: true });
    expect(rpcCalls("set_ministry_writes_plan")).toEqual([["portal", "set_ministry_writes_plan", { p_ministry: MIN, p_on: false }]]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("both refuse a non-admin and an admin without two-step sign-in before the RPC", async () => {
    rpc.mockImplementation(async () => ({ data: false, error: null }));
    expect(await setPlanApprover(OTHER, true)).toEqual({ ok: false, error: "Only an approved admin can do that." });
    expect(await setMinistryWritesPlan(MIN, true)).toEqual({ ok: false, error: "Only an approved admin can do that." });
    asAdmin({ aal2: false });
    const aal2 = "Turn on two-step sign-in for your account before using this action.";
    expect(await setPlanApprover(OTHER, true)).toEqual({ ok: false, error: aal2 });
    expect(await setMinistryWritesPlan(MIN, true)).toEqual({ ok: false, error: aal2 });
    expect(rpcCalls("set_plan_approver")).toEqual([]);
    expect(rpcCalls("set_ministry_writes_plan")).toEqual([]);
  });

  it("both validate their arguments before any call", async () => {
    asAdmin();
    expect((await setPlanApprover("someone", true)).ok).toBe(false);
    expect((await setMinistryWritesPlan(MIN, "yes" as unknown as boolean)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("explains that only leadership and admins can approve plans", async () => {
    asAdmin({ refusal: { code: "22023", message: "invalid argument" } });
    expect(await setPlanApprover(OTHER, true)).toEqual({
      ok: false,
      error: "Only approved leadership and admins can approve plans.",
    });
  });

  it("maps any other refusal to the generic line", async () => {
    asAdmin({ refusal: { code: "42501", message: "you cannot change this plan" } });
    expect(await setMinistryWritesPlan(MIN, true)).toEqual({ ok: false, error: "Something went wrong. Please try again." });
  });

  it("explains own approval only when the target is the signed-in admin; any other 42501 stays generic", async () => {
    getUser.mockResolvedValue({ data: { user: { id: ME } }, error: null });
    asAdmin({ refusal: { code: "42501", message: "only a super admin can change their own plan approval" } });
    expect(await setPlanApprover(ME, true)).toEqual({
      ok: false,
      error: "Only a super admin can change their own plan approval. Ask a super admin.",
    });
    asAdmin({ refusal: { code: "42501", message: "you cannot change this plan" } });
    expect(await setPlanApprover(OTHER, true)).toEqual({ ok: false, error: "Something went wrong. Please try again." });
  });
});

describe("clearPreferredName", () => {
  function asSuper(opts: { superAdmin?: boolean; refusal?: { code: string; message: string } } = {}) {
    getUser.mockResolvedValue({ data: { user: { id: ME } }, error: null });
    rpc.mockImplementation(async (_schema: string, fn: string) => {
      if (fn === "can_manage_people") return { data: opts.superAdmin ?? true, error: null };
      if (fn === "admin_clear_preferred_name" && opts.refusal) return { data: null, error: opts.refusal };
      return { data: null, error: null };
    });
  }

  it("refuses anyone who isn't a super admin, before the RPC", async () => {
    asSuper({ superAdmin: false });
    expect(await clearPreferredName(OTHER)).toEqual({ ok: false, error: "Only a super admin can do that." });
    expect(rpcCalls("admin_clear_preferred_name")).toEqual([]);
  });

  it("refuses a bad id without any call", async () => {
    asSuper();
    expect(await clearPreferredName("not-a-uuid")).toEqual({ ok: false, error: "We couldn’t find that person." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("calls admin_clear_preferred_name as the super admin's own session, which audits, and refreshes the person page", async () => {
    asSuper();
    expect(await clearPreferredName(OTHER)).toMatchObject({ ok: true });
    expect(rpcCalls("admin_clear_preferred_name")).toEqual([["portal", "admin_clear_preferred_name", { p_profile: OTHER }]]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(tableCalls()).toEqual([]);
    expect(revalidatePath).toHaveBeenCalledWith(`/portal/admin/people/${OTHER}`);
  });

  it("maps an unknown person to the not-found line and anything else to the generic line, never the database text", async () => {
    asSuper({ refusal: { code: "22023", message: "no such person" } });
    expect(await clearPreferredName(OTHER)).toEqual({ ok: false, error: "We couldn’t find that person." });
    asSuper({ refusal: { code: "42501", message: "only a super admin can clear a preferred name" } });
    expect(await clearPreferredName(OTHER)).toEqual({ ok: false, error: "Something went wrong. Please try again." });
  });
});
