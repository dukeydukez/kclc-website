import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fullPlan } from "./fixtures/fullPlan";
import { pruneHidden } from "./readiness";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Result = { data?: unknown; error: { code?: string; message?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

// Chainable stand-in for the query builder; each await resolves with the next
// queued result for "<table>.<first op>". RPCs resolve with the next queued
// result for their name.
let calls: Call[] = [];
let results: Record<string, Result[]> = {};
let rpcResults: Record<string, Result[]> = {};
let signedIn = true;
let role = "staff";
const OPS = ["select", "insert", "eq"];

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

const rpc = vi.fn(async (fn: string, _args?: unknown): Promise<Result> => {
  if (fn === "my_access") return { data: [{ status: "approved", church_role: role }], error: null };
  return rpcResults[fn]?.shift() ?? { data: null, error: null };
});
const createClient = vi.fn(async () => ({
  auth: { getUser: async () => ({ data: { user: signedIn ? { id: UID } : null }, error: null }) },
  from: (table: string) => builder(table),
  schema: () => ({ rpc: (fn: string, args?: unknown) => rpc(fn, args) }),
}));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: () => createClient() }));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const nudgePushDrain = vi.fn();
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain }));

const { addPlanComment, finalizePlan, reopenPlan, resolvePlanComment, savePlanDraft, setPlanDates, submitPlan } = await import("./actions");

const UID = "11111111-1111-4111-8111-111111111111";
const MINISTRY = "22222222-2222-4222-8222-222222222222";
const SNAP = "33333333-3333-4333-8333-333333333333";
const COMMENT = "44444444-4444-4444-8444-444444444444";
const GENERIC = "Something went wrong. Please try again.";
const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const CONFLICT = "Someone else changed this plan since you opened it. Your text is kept on this device. Reload to see their changes.";
const NOT_YOURS = "You can’t change this plan.";
const LOCKED = "This plan is Final. Ask the pastor if it needs to change.";
const RELOAD = "Reload the page and try again.";

const rpcCalls = (fn: string) => rpc.mock.calls.filter((c) => c[0] === fn);
const tableOps = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);
const revalidatedBoth = () => {
  expect(revalidatePath).toHaveBeenCalledWith("/portal/plans");
  expect(revalidatePath).toHaveBeenCalledWith(`/portal/plans/${MINISTRY}`);
};

beforeEach(() => {
  calls = [];
  results = {};
  role = "staff";
  rpcResults = {};
  signedIn = true;
  revalidatePath.mockReset();
  createClient.mockClear();
  rpc.mockClear();
  nudgePushDrain.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("savePlanDraft", () => {
  const input = { ministryId: MINISTRY, revision: 4, content: { leader: "Ada", spending: "No" } };

  it("saves through save_plan_draft as the caller and returns the new revision", async () => {
    rpcResults.save_plan_draft = [{ data: 5, error: null }];
    const out = await savePlanDraft(input);
    expect(out).toMatchObject({ ok: true, revision: 5 });
    expect(out.ok && !Number.isNaN(Date.parse(out.savedAt))).toBe(true);
    expect(rpcCalls("save_plan_draft")[0][1]).toEqual({ p_ministry: MINISTRY, p_content: input.content, p_revision: 4 });
  });

  it("never revalidates, so an autosave doesn't re-render the page", async () => {
    rpcResults.save_plan_draft = [{ data: 5, error: null }];
    expect((await savePlanDraft(input)).ok).toBe(true);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers bad input with plain copy, never zod's own text", async () => {
    expect(await savePlanDraft({ ...input, revision: 4.5 })).toEqual({ ok: false, error: RELOAD });
    expect(await savePlanDraft({ ...input, content: { spending: "Maybe" } })).toEqual({ ok: false, error: GENERIC });
    expect(await savePlanDraft({ ...input, content: "plan" })).toEqual({ ok: false, error: GENERIC });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("flags a revision conflict", async () => {
    rpcResults.save_plan_draft = [{ data: null, error: { code: "40001", message: "plan changed elsewhere" } }];
    expect(await savePlanDraft(input)).toEqual({ ok: false, error: CONFLICT, conflict: true });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a too-large draft and a Final plan to their copy", async () => {
    rpcResults.save_plan_draft = [
      { data: null, error: { code: "22001", message: "plan is too large" } },
      { data: null, error: { code: "55000", message: "plan is final" } },
    ];
    expect(await savePlanDraft(input)).toEqual({
      ok: false,
      error: "This plan is too long to save. Shorten the longest answers and try again.",
    });
    expect(await savePlanDraft(input)).toEqual({ ok: false, error: LOCKED, stop: true });
  });

  it("flags a save that isn't theirs to make so autosave stops retrying", async () => {
    rpcResults.save_plan_draft = [{ data: null, error: { code: "42501", message: "you cannot change this plan" } }];
    expect(await savePlanDraft(input)).toEqual({ ok: false, error: "You can’t change this plan.", stop: true });
  });

  it("refuses content the plan schema refuses before calling Supabase", async () => {
    expect((await savePlanDraft({ ...input, content: { spending: "Maybe" } })).ok).toBe(false);
    expect((await savePlanDraft({ ...input, ministryId: "youth" })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("asks a signed-out caller to sign in again", async () => {
    signedIn = false;
    expect(await savePlanDraft(input)).toEqual({ ok: false, error: SIGNED_OUT });
  });

  it("returns the generic line when the client throws", async () => {
    createClient.mockRejectedValueOnce(new Error("boom"));
    expect(await savePlanDraft(input)).toEqual({ ok: false, error: GENERIC });
  });
});

describe("submitPlan", () => {
  const input = { ministryId: MINISTRY, revision: 4 };
  const stored = (content: unknown, revision = 4): Result[] => [{ data: [{ content, revision }], error: null }];

  it("refuses an incomplete plan with what's missing, without calling submit_plan", async () => {
    results["ministry_plans.select"] = stored({ leader: "Ada" });
    const out = await submitPlan(input);
    expect(out).toMatchObject({ ok: false, error: "Still to answer before you submit" });
    const missing = "missing" in out ? out.missing : undefined;
    expect(missing?.length).toBeGreaterThan(0);
    expect(missing?.[0]).toEqual({ section: 1, label: expect.any(String) });
    expect(Object.keys(missing?.[0] ?? {}).sort()).toEqual(["label", "section"]);
    expect(rpcCalls("submit_plan")).toEqual([]);
  });

  it("submits the pruned content at the current revision, and never saves the pruned draft", async () => {
    // Spending No hides the budget lines: the snapshot drops them, the draft keeps them.
    const content = { ...fullPlan, spending: "No" as const };
    expect(content.budgetLines?.length).toBeGreaterThan(0);
    results["ministry_plans.select"] = stored(content);
    rpcResults.submit_plan = [{ data: SNAP, error: null }];
    expect(await submitPlan(input)).toMatchObject({ ok: true });
    const args = rpcCalls("submit_plan")[0][1] as { p_ministry: string; p_revision: number; p_content: Record<string, unknown> };
    expect(args).toEqual({ p_ministry: MINISTRY, p_revision: 4, p_content: pruneHidden(content) });
    expect(args.p_content).not.toHaveProperty("budgetLines");
    expect(rpcCalls("save_plan_draft")).toEqual([]);
    expect(tableOps("ministry_plans", "eq")[0].args).toEqual(["ministry_id", MINISTRY]);
    revalidatedBoth();
  });

  it("flags a conflict, as savePlanDraft does, when the stored draft has moved past the caller's revision", async () => {
    results["ministry_plans.select"] = stored(fullPlan, 5);
    expect(await submitPlan(input)).toEqual({ ok: false, error: CONFLICT, conflict: true });
    expect(rpcCalls("submit_plan")).toEqual([]);
  });

  it("refuses a plan the caller can't read", async () => {
    results["ministry_plans.select"] = [{ data: [], error: null }];
    expect(await submitPlan(input)).toEqual({ ok: false, error: NOT_YOURS });
    expect(rpcCalls("submit_plan")).toEqual([]);
  });

  it("maps submit_plan's refusals", async () => {
    results["ministry_plans.select"] = [...stored(fullPlan), ...stored(fullPlan), ...stored(fullPlan)];
    rpcResults.submit_plan = [
      { data: null, error: { code: "55000", message: "plan is not changed" } },
      { data: null, error: { code: "42501", message: "you cannot change this plan" } },
      { data: null, error: { code: "40001", message: "plan changed elsewhere" } },
    ];
    expect(await submitPlan(input)).toEqual({ ok: false, error: "You’ve already submitted this version. Make a change, then submit again." });
    expect(await submitPlan(input)).toEqual({ ok: false, error: NOT_YOURS });
    expect(await submitPlan(input)).toEqual({ ok: false, error: CONFLICT, conflict: true });
  });

  it("fails generic when the read fails or the stored draft doesn't parse", async () => {
    results["ministry_plans.select"] = [{ data: null, error: { code: "XX000" } }, ...stored({ spending: "Maybe" })];
    expect(await submitPlan(input)).toEqual({ ok: false, error: GENERIC });
    expect(await submitPlan(input)).toEqual({ ok: false, error: GENERIC });
  });

  it("validates before calling Supabase, and asks a signed-out caller to sign in", async () => {
    expect(await submitPlan({ ministryId: MINISTRY, revision: -1 })).toEqual({ ok: false, error: RELOAD });
    expect(await submitPlan({ ministryId: MINISTRY, revision: 2.5 })).toEqual({ ok: false, error: RELOAD });
    expect(createClient).not.toHaveBeenCalled();
    signedIn = false;
    expect(await submitPlan(input)).toEqual({ ok: false, error: SIGNED_OUT });
  });
});

describe("finalizePlan", () => {
  it("finalizes the given snapshot", async () => {
    expect(await finalizePlan({ ministryId: MINISTRY, snapshotId: SNAP })).toMatchObject({ ok: true });
    expect(rpcCalls("finalize_plan")[0][1]).toEqual({ p_ministry: MINISTRY, p_snapshot: SNAP });
    revalidatedBoth();
  });

  it("maps a plan that's already Final", async () => {
    rpcResults.finalize_plan = [{ data: null, error: { code: "55000", message: "plan is final" } }];
    expect(await finalizePlan({ ministryId: MINISTRY, snapshotId: SNAP })).toEqual({ ok: false, error: LOCKED });
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("nudges the alert drain once on success", async () => {
    await finalizePlan({ ministryId: MINISTRY, snapshotId: SNAP });
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
  });

  it("validates first", async () => {
    expect((await finalizePlan({ ministryId: MINISTRY, snapshotId: "latest" })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe("reopenPlan", () => {
  it("reopens with the trimmed reason", async () => {
    expect(await reopenPlan({ ministryId: MINISTRY, reason: "  Board asked for changes.  " })).toMatchObject({ ok: true });
    expect(rpcCalls("reopen_plan")[0][1]).toEqual({ p_ministry: MINISTRY, p_reason: "Board asked for changes." });
    revalidatedBoth();
  });

  it("maps a plan that isn't Final", async () => {
    rpcResults.reopen_plan = [{ data: null, error: { code: "55000", message: "plan is not final" } }];
    expect(await reopenPlan({ ministryId: MINISTRY, reason: "Board" })).toEqual({ ok: false, error: "This plan isn’t Final." });
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("nudges the alert drain once on success", async () => {
    await reopenPlan({ ministryId: MINISTRY, reason: "Board asked for changes." });
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
  });

  it("refuses a blank reason before calling Supabase", async () => {
    expect((await reopenPlan({ ministryId: MINISTRY, reason: "   " })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe("addPlanComment", () => {
  const input = { ministryId: MINISTRY, section: 3, parentId: null, snapshotId: SNAP, body: " Can goal two start sooner? " };

  it("adds a comment as the caller", async () => {
    results["plan_comments.insert"] = [{ data: null, error: null }];
    expect(await addPlanComment(input)).toMatchObject({ ok: true });
    expect(tableOps("plan_comments", "insert")[0].args[0]).toEqual({
      ministry_id: MINISTRY,
      section: 3,
      parent_id: null,
      snapshot_id: SNAP,
      kind: "comment",
      discussed_on: null,
      body: "Can goal two start sooner?",
    });
    revalidatedBoth();
  });

  it("adds an offline note with the date it was discussed", async () => {
    results["plan_comments.insert"] = [{ data: null, error: null }];
    expect(await addPlanComment({ ...input, offline: { discussedOn: "2027-01-20" } })).toMatchObject({ ok: true });
    expect(tableOps("plan_comments", "insert")[0].args[0]).toMatchObject({ kind: "offline_note", discussed_on: "2027-01-20" });
  });

  it("refuses a body over 4000 characters before any database call", async () => {
    expect((await addPlanComment({ ...input, body: "x".repeat(4001) })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it("answers a bad section, parent or snapshot with plain copy before any database call", async () => {
    expect(await addPlanComment({ ...input, section: 11 })).toEqual({ ok: false, error: RELOAD });
    expect(await addPlanComment({ ...input, section: 1.5 })).toEqual({ ok: false, error: RELOAD });
    expect(await addPlanComment({ ...input, parentId: "c1" })).toEqual({ ok: false, error: RELOAD });
    expect(await addPlanComment({ ...input, snapshotId: "latest" })).toEqual({ ok: false, error: RELOAD });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("refuses an offline note without a valid date before any database call", async () => {
    expect(await addPlanComment({ ...input, offline: { discussedOn: "2027-02-30" } })).toEqual({ ok: false, error: "Use a real date." });
    expect((await addPlanComment({ ...input, offline: { discussedOn: "2027-02-30" } })).ok).toBe(false);
    expect((await addPlanComment({ ...input, offline: { discussedOn: "" } })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("maps the comment guard's refusals", async () => {
    results["plan_comments.insert"] = [
      { data: null, error: { code: "42501", message: "you cannot comment on this plan" } },
      { data: null, error: { code: "55000", message: "plan is final" } },
    ];
    expect(await addPlanComment(input)).toEqual({ ok: false, error: NOT_YOURS });
    expect(await addPlanComment(input)).toEqual({ ok: false, error: LOCKED });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("nudges the alert drain once after the comment is saved", async () => {
    results["plan_comments.insert"] = [{ data: null, error: null }];
    expect(await addPlanComment(input)).toMatchObject({ ok: true });
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
  });
});

describe("resolvePlanComment", () => {
  it("resolves through resolve_plan_comment and refreshes the comment's plan", async () => {
    results["plan_comments.select"] = [{ data: [{ ministry_id: MINISTRY }], error: null }];
    expect(await resolvePlanComment({ commentId: COMMENT, resolved: true })).toMatchObject({ ok: true });
    expect(rpcCalls("resolve_plan_comment")[0][1]).toEqual({ p_comment: COMMENT, p_resolved: true });
    revalidatedBoth();
  });

  it("refuses a comment the caller can't see without calling the RPC", async () => {
    results["plan_comments.select"] = [{ data: [], error: null }];
    expect(await resolvePlanComment({ commentId: COMMENT, resolved: false })).toEqual({ ok: false, error: NOT_YOURS });
    expect(rpcCalls("resolve_plan_comment")).toEqual([]);
  });

  it("validates first, with plain copy", async () => {
    expect(await resolvePlanComment({ commentId: "c1", resolved: true })).toEqual({ ok: false, error: RELOAD });
    expect(await resolvePlanComment({ commentId: COMMENT, resolved: "yes" as unknown as boolean })).toEqual({ ok: false, error: RELOAD });
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe("setPlanDates", () => {
  const NEEDS_AAL2 = "Turn on two-step sign-in for your account before using this action.";

  it("sets the three dates as an admin at aal2, null clearing one", async () => {
    role = "admin";
    rpcResults.session_aal2 = [{ data: true, error: null }];
    expect(await setPlanDates({ initialDue: "2027-01-11", revisedDue: "2027-02-08", boardSignoff: null })).toMatchObject({ ok: true });
    expect(rpcCalls("set_plan_dates")[0][1]).toEqual({ p_initial: "2027-01-11", p_revised: "2027-02-08", p_board: null });
    expect(revalidatePath).toHaveBeenCalledWith("/portal/plans", "layout");
  });

  it("a super admin at aal2 sets them too", async () => {
    role = "super_admin";
    rpcResults.session_aal2 = [{ data: true, error: null }];
    expect(await setPlanDates({ initialDue: null, revisedDue: null, boardSignoff: null })).toMatchObject({ ok: true });
    expect(rpcCalls("set_plan_dates")).toHaveLength(1);
  });

  it("refuses leadership and staff before any RPC", async () => {
    for (const r of ["leadership", "staff"]) {
      role = r;
      expect(await setPlanDates({ initialDue: null, revisedDue: null, boardSignoff: null })).toEqual({
        ok: false,
        error: "Only an admin can change the plan dates.",
      });
    }
    expect(rpcCalls("set_plan_dates")).toEqual([]);
  });

  it("refuses an admin without aal2 before the RPC", async () => {
    role = "admin";
    rpcResults.session_aal2 = [{ data: false, error: null }];
    expect(await setPlanDates({ initialDue: null, revisedDue: null, boardSignoff: null })).toEqual({ ok: false, error: NEEDS_AAL2 });
    expect(rpcCalls("set_plan_dates")).toEqual([]);
  });

  it("maps a refusal and validates first", async () => {
    role = "admin";
    rpcResults.session_aal2 = [{ data: true, error: null }];
    rpcResults.set_plan_dates = [{ data: null, error: { code: "42501", message: "you cannot change this plan" } }];
    expect(await setPlanDates({ initialDue: null, revisedDue: null, boardSignoff: null })).toEqual({ ok: false, error: NOT_YOURS });
    createClient.mockClear();
    expect((await setPlanDates({ initialDue: "2027-02-30", revisedDue: null, boardSignoff: null })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });
});
