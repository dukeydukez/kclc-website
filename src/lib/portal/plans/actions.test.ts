import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string; message?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

// Chainable stand-in for the query builder; each await resolves with the next
// queued result for "<table>.<first op>".
let calls: Call[] = [];
let results: Record<string, Result[]> = {};
let signedIn = true;
const OPS = ["select", "update", "eq", "is"];

function builder(table: string) {
  let key = "";
  const chain: Record<string, unknown> = {};
  for (const op of OPS) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      if (!key) key = `${table}.${op}`;
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(results[key]?.shift() ?? { data: [], error: null });
  return chain;
}

const createClient = vi.fn(async () => ({
  auth: { getUser: async () => ({ data: { user: signedIn ? { id: UID } : null }, error: null }) },
  from: (table: string) => builder(table),
  schema: () => ({
    rpc: async (fn: string) =>
      fn === "my_access" ? { data: [{ status: "approved", church_role: "staff" }], error: null } : { data: null, error: { message: "unknown" } },
  }),
}));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: () => createClient() }));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const { updatePlan } = await import("./actions");

const UID = "11111111-1111-4111-8111-111111111111";
const MINISTRY = "22222222-2222-4222-8222-222222222222";
const FILE = "55555555-5555-4555-8555-555555555555";
const LEAD_ONLY = "Only this ministry’s lead or leadership can update this plan.";
const SEEN = "2026-12-14T15:00:00.123456+00:00";
const CHANGED = "Someone else just changed this plan. Refresh to see it.";
const input = { ministryId: MINISTRY, status: "initial", fileId: FILE, updatedAt: SEEN };
const ops = (op: string) => calls.filter((c) => c.table === "ministry_plans" && c.op === op);

beforeEach(() => {
  calls = [];
  results = {};
  signedIn = true;
  revalidatePath.mockReset();
  createClient.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("updatePlan", () => {
  it("updates status and file as the caller and revalidates the board", async () => {
    results["ministry_plans.update"] = [{ data: [{ ministry_id: MINISTRY }], error: null }];
    expect(await updatePlan(input)).toEqual({ ok: true, message: "Plan saved." });
    expect(ops("update")[0].args[0]).toEqual({ status: "initial", file_id: FILE });
    expect(ops("eq")[0].args).toEqual(["ministry_id", MINISTRY]);
    expect(ops("eq")[1].args).toEqual(["updated_at", SEEN]);
    expect(ops("select")).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledWith("/portal/plans");
  });

  it("updatePlan rejects an unknown status before calling Supabase", async () => {
    const out = await updatePlan({ ...input, status: "approved" });
    expect(out.ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("rejects a bad ministry or file id before calling Supabase", async () => {
    expect((await updatePlan({ ...input, ministryId: "youth" })).ok).toBe(false);
    expect((await updatePlan({ ...input, fileId: "plan.pdf" })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("asks a signed-out caller to sign in again", async () => {
    signedIn = false;
    expect(await updatePlan(input)).toEqual({ ok: false, error: "Your session has ended. Sign in again to continue." });
  });

  it("updatePlan maps 42501 to the lead-or-leadership message", async () => {
    results["ministry_plans.update"] = [{ data: null, error: { code: "42501", message: "new row violates row-level security policy" } }];
    expect(await updatePlan(input)).toEqual({ ok: false, error: LEAD_ONLY });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("maps the status guard's refusal to the lead-or-leadership message", async () => {
    results["ministry_plans.update"] = [{ data: null, error: { code: "42501", message: "you cannot set this plan status" } }];
    expect(await updatePlan(input)).toEqual({ ok: false, error: LEAD_ONLY });
  });

  it("maps a file from outside the ministry's folder to a choose-again message", async () => {
    results["ministry_plans.update"] = [{ data: null, error: { code: "23514", message: "plan file must be in this ministry’s folder" } }];
    expect(await updatePlan(input)).toEqual({ ok: false, error: "Choose a file from this ministry’s folder." });
  });

  it("maps the read-only columns refusal to the generic message", async () => {
    results["ministry_plans.update"] = [{ data: null, error: { code: "42501", message: "plan ministry and created date are read-only" } }];
    expect(await updatePlan(input)).toEqual({ ok: false, error: "Something went wrong. Please try again." });
  });

  it("only saves over the version the editor loaded; a never-changed plan matches on a null updated_at", async () => {
    results["ministry_plans.update"] = [{ data: [{ ministry_id: MINISTRY }], error: null }];
    expect((await updatePlan({ ...input, updatedAt: null })).ok).toBe(true);
    expect(ops("is")[0].args).toEqual(["updated_at", null]);
    expect(ops("eq").map((c) => c.args[0])).toEqual(["ministry_id"]);
  });

  it("tells the caller someone else changed the plan when the row moved on since they loaded it", async () => {
    results["ministry_plans.update"] = [{ data: [], error: null }];
    results["ministry_plans.select"] = [{ data: [{ updated_at: "2026-12-14T16:30:00+00:00" }], error: null }];
    expect(await updatePlan(input)).toEqual({ ok: false, error: CHANGED });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a malformed updatedAt before calling Supabase", async () => {
    expect((await updatePlan({ ...input, updatedAt: "yesterday" })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("treats an update that matched no rows as an RLS refusal", async () => {
    results["ministry_plans.update"] = [{ data: [], error: null }];
    results["ministry_plans.select"] = [{ data: [{ updated_at: SEEN }], error: null }];
    expect(await updatePlan(input)).toEqual({ ok: false, error: LEAD_ONLY });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("returns the generic message when the client throws", async () => {
    createClient.mockRejectedValueOnce(new Error("boom"));
    expect(await updatePlan(input)).toEqual({ ok: false, error: "Something went wrong. Please try again." });
  });
});
