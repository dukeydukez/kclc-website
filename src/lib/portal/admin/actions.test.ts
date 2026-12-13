import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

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

const updateUserById = vi.fn();
const listFactors = vi.fn();
const deleteFactor = vi.fn();
const createPortalAdminClient = vi.fn(() => ({
  auth: { admin: { updateUserById, mfa: { listFactors, deleteFactor } } },
}));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const sendPortalEmail = vi.fn();
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const actions = await import("./actions");
const { approvePerson, declinePerson, suspendPerson, reinstatePerson, setChurchRole, setMfaRequiredFrom, resetTwoFactor } =
  actions;

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const MIN = "22222222-2222-4222-8222-222222222222";

const rpcCalls = (fn: string) => rpc.mock.calls.filter((c) => c[1] === fn);
const tableCalls = () => calls.filter((c) => c.table !== "");
const updates = (table: string) => calls.filter((c) => c.table === table && c.op === "update");

function target(over: Partial<{ id: string; status: string; church_role: string; mfa_required_from: string | null }> = {}) {
  return { id: OTHER, full_name: "Marsha Brown", status: "approved", church_role: "staff", mfa_required_from: null, ...over };
}

/** Queue the profile read, then (optionally) the admin count, then the update. */
function queueProfiles(t: ReturnType<typeof target>, opts: { adminCount?: number; updated?: boolean } = {}) {
  results["profiles.select"] = [{ data: t, error: null }];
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
  getUser.mockReset().mockResolvedValue({ data: { user: { id: ME } }, error: null });
  rpc.mockReset().mockImplementation(async (_schema: string, fn: string) => {
    if (fn === "can_administer") return { data: true, error: null };
    if (fn === "profile_contact") return { data: [{ email: "marsha@example.com", phone: null }], error: null };
    return { data: 1, error: null };
  });
  updateUserById.mockReset().mockResolvedValue({ data: { user: {} }, error: null });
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

describe("admin gate", () => {
  const everyAction: [string, () => Promise<unknown>][] = [
    ["approvePerson", () => approvePerson({ profileId: OTHER, churchRole: "staff", memberships: [{ ministryId: MIN, role: "team" }] })],
    ["declinePerson", () => declinePerson(OTHER)],
    ["suspendPerson", () => suspendPerson(OTHER)],
    ["reinstatePerson", () => reinstatePerson(OTHER)],
    ["setChurchRole", () => setChurchRole(OTHER, "leadership")],
    ["setMfaRequiredFrom", () => setMfaRequiredFrom(OTHER, "2027-01-08")],
    ["resetTwoFactor", () => resetTwoFactor(OTHER)],
  ];

  it.each(everyAction)("%s refuses a non-admin before any table or Auth call", async (_name, run) => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await run()).toMatchObject({ ok: false, error: "Only an approved admin can do that." });
    expect(tableCalls()).toEqual([]);
    expect(rpc.mock.calls.map((c) => c[1])).toEqual(["can_administer"]);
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

describe("last-admin guard", () => {
  it("an admin can't suspend themselves", async () => {
    expect(await suspendPerson(ME)).toMatchObject({ ok: false });
    expect(updates("profiles")).toEqual([]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("the last admin can't demote themselves", async () => {
    queueProfiles(target({ id: ME, church_role: "admin" }), { adminCount: 1 });
    const result = await setChurchRole(ME, "leadership");
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toMatch(/last admin/i);
    expect(updates("profiles")).toEqual([]);
  });

  it("an admin can demote themselves when another admin remains", async () => {
    queueProfiles(target({ id: ME, church_role: "admin", mfa_required_from: "2026-12-01" }), { adminCount: 2 });
    expect(await setChurchRole(ME, "leadership")).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ church_role: "leadership" });
  });

  it("refuses to demote an admin when the admin count can't be read", async () => {
    results["profiles.select"] = [
      { data: target({ church_role: "admin" }), error: null },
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
    expect(sendPortalEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "marsha@example.com" }));
    expect(rpcCalls("log_admin_action")[0][2]).toMatchObject({ p_action: "email.approved", p_detail: { sent: true } });
  });

  it("still approves when the email fails, and says so", async () => {
    queueProfiles(target({ status: "pending" }));
    sendPortalEmail.mockResolvedValue(false);
    const result = await approvePerson({ profileId: OTHER, churchRole: "member", memberships: [] });
    expect(result).toMatchObject({ ok: true });
    expect(JSON.stringify(result)).toMatch(/email/i);
    expect(updates("profiles")).toHaveLength(1);
  });

  it("only approves someone who is waiting", async () => {
    queueProfiles(target({ status: "suspended" }));
    expect(await approvePerson({ profileId: OTHER, churchRole: "member", memberships: [] })).toMatchObject({ ok: false });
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
    queueProfiles(target({ church_role: "leadership" }));
    expect(await setMfaRequiredFrom(OTHER, "2027-01-08")).toMatchObject({ ok: true });
    expect(updates("profiles")[0].args[0]).toEqual({ mfa_required_from: "2027-01-08" });
  });

  it("rejects a date that doesn't exist", async () => {
    expect(await setMfaRequiredFrom(OTHER, "2027-02-30")).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });
});
