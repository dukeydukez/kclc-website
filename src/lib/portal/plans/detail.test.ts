import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

type Result = { data?: unknown; error: { code?: string } | null };
let results: Record<string, Result> = {};
let role = "staff";
let approver = false;
let signedIn = true;
const OPS = ["select", "eq", "in", "is", "not", "order", "limit"];

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const op of OPS) chain[op] = () => chain;
  chain.then = (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(results[table] ?? { data: [], error: null }).then(resolve, reject);
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: "u1" } : null }, error: null }) },
    from: (table: string) => builder(table),
    schema: () => ({
      rpc: async (name: string) =>
        name === "can_approve_plans"
          ? { data: approver, error: null }
          : { data: [{ status: "approved", church_role: role }], error: null },
    }),
  }),
}));

const { loadPlanDetail } = await import("./detail");

const M = "22222222-2222-4222-8222-222222222222";
const SNAP = "33333333-3333-4333-8333-333333333333";

const snapshot = { id: SNAP, number: 1, round: "initial", submitted_at: "2026-12-20T15:00:00Z", content: { leader: "Ada" } };

function seed({
  status = "initial",
  reviewState = "with_reviewers",
  members = [] as { profile_id: string; role: string }[],
  withSnapshot = true,
} = {}) {
  results = {
    ministries: { data: [{ id: M, name: "Youth", writes_plan: true }], error: null },
    ministry_plans: { data: [{ status, review_state: reviewState, revision: 4, draft_saved_at: "2026-12-20T14:00:00Z", content: { leader: "Ada", serves: "Teens" } }], error: null },
    plan_snapshots: { data: withSnapshot ? [snapshot] : [], error: null },
    ministry_members: { data: members, error: null },
    plan_comments: { data: [], error: null },
    plan_dates: { data: [{ initial_due: "2027-01-11", revised_due: null, board_signoff: null }], error: null },
  };
}

const lead = { profile_id: "u1", role: "lead" };
const team = { profile_id: "u1", role: "team" };
const otherLead = { profile_id: "u2", role: "lead" };

async function viewer() {
  const out = await loadPlanDetail(M);
  if (out.kind !== "ok") throw new Error(`expected ok, got ${out.kind}`);
  return out.data.viewer;
}

beforeEach(() => {
  results = {};
  role = "staff";
  approver = false;
  signedIn = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadPlanDetail", () => {
  it("is signed_out without a session", async () => {
    signedIn = false;
    expect(await loadPlanDetail(M)).toEqual({ kind: "signed_out" });
  });

  it("is not_found for a malformed id or a plan RLS hides", async () => {
    expect(await loadPlanDetail("not-a-uuid")).toEqual({ kind: "not_found" });
    seed();
    results.ministry_plans = { data: [], error: null };
    expect(await loadPlanDetail(M)).toEqual({ kind: "not_found" });
  });

  it("fails closed on a read error or content that doesn't parse", async () => {
    seed({ members: [team] });
    results.plan_comments = { data: null, error: { code: "57014" } };
    expect(await loadPlanDetail(M)).toEqual({ kind: "error" });
    seed({ members: [team] });
    results.plan_snapshots = { data: [{ ...snapshot, content: { confirmed: "yes" } }], error: null };
    expect(await loadPlanDetail(M)).toEqual({ kind: "error" });
  });

  it("shapes the plan, its latest snapshot, dates and lead ids", async () => {
    seed({ members: [team, otherLead] });
    const out = await loadPlanDetail(M);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data).toMatchObject({
      ministryId: M,
      name: "Youth",
      writesPlan: true,
      round: "initial",
      reviewState: "with_reviewers",
      revision: 4,
      draftSavedAt: "2026-12-20T14:00:00Z",
      content: { leader: "Ada", serves: "Teens" },
      latestSnapshot: { id: SNAP, number: 1, round: "initial", submittedAt: "2026-12-20T15:00:00Z", content: { leader: "Ada" } },
      dates: { set: true, lines: ["Initial plans due January 11, 2027"] },
    });
    expect(out.data.viewer.leadIds).toEqual(["u2"]);
    expect(out.data.viewer.id).toBe("u1");
  });

  it("names comment authors, and a deleted author as Former staff", async () => {
    seed({ members: [team] });
    results.plan_comments = {
      data: [
        { id: "c1", section: 3, parent_id: null, kind: "comment", discussed_on: null, body: "Why?", author_id: "u2", created_at: "2026-12-21T15:00:00Z", resolved_at: null },
        { id: "c2", section: 3, parent_id: "c1", kind: "comment", discussed_on: null, body: "Because.", author_id: null, created_at: "2026-12-22T15:00:00Z", resolved_at: null },
      ],
      error: null,
    };
    results.profiles = { data: [{ id: "u2", full_name: "Corinne Baptiste" }], error: null };
    const out = await loadPlanDetail(M);
    if (out.kind !== "ok") throw new Error(out.kind);
    expect(out.data.comments).toEqual([
      { id: "c1", section: 3, parentId: null, kind: "comment", discussedOn: null, body: "Why?", authorId: "u2", authorName: "Corinne Baptiste", createdAt: "2026-12-21T15:00:00Z", resolvedAt: null },
      { id: "c2", section: 3, parentId: "c1", kind: "comment", discussedOn: null, body: "Because.", authorId: null, authorName: "Former staff", createdAt: "2026-12-22T15:00:00Z", resolvedAt: null },
    ]);
  });

  it("a team member can edit but not submit", async () => {
    seed({ members: [team, otherLead] });
    expect(await viewer()).toMatchObject({ canEdit: true, canSubmit: false, canReview: false, canFinalize: false, canReopen: false });
  });

  it("a lead can edit and submit", async () => {
    seed({ members: [lead], reviewState: "draft" });
    expect(await viewer()).toMatchObject({ canEdit: true, canSubmit: true, canReview: false, leadIds: ["u1"] });
    seed({ members: [lead], reviewState: "revising" });
    expect(await viewer()).toMatchObject({ canSubmit: true });
  });

  it("a lead can keep editing but not submit while the plan is with reviewers", async () => {
    seed({ members: [lead], reviewState: "with_reviewers" });
    expect(await viewer()).toMatchObject({ canEdit: true, canSubmit: false });
  });

  it("nobody reviews a Final plan", async () => {
    role = "leadership";
    approver = true;
    seed({ members: [otherLead], status: "final", reviewState: "draft" });
    expect(await viewer()).toMatchObject({ canReview: false, canReopen: true });
    approver = false;
    expect(await viewer()).toMatchObject({ canReview: false });
  });

  it("an approver in another group finalizes only a submitted plan that isn't Final", async () => {
    role = "leadership";
    approver = true;
    seed({ members: [otherLead] });
    expect(await viewer()).toMatchObject({ canEdit: false, canSubmit: false, canReview: true, canFinalize: true, canReopen: false });
    seed({ members: [otherLead], withSnapshot: false, status: "not_started" });
    expect(await viewer()).toMatchObject({ canFinalize: false });
    seed({ members: [otherLead], status: "final" });
    expect(await viewer()).toMatchObject({ canFinalize: false, canReopen: true });
  });

  it("an approver who belongs to the ministry neither reviews nor finalizes it", async () => {
    role = "leadership";
    approver = true;
    seed({ members: [team] });
    expect(await viewer()).toMatchObject({ canEdit: true, canReview: false, canFinalize: false, canReopen: false });
  });

  it("leadership without the approver flag reviews but never finalizes", async () => {
    role = "leadership";
    seed({ members: [otherLead] });
    expect(await viewer()).toMatchObject({ canReview: true, canFinalize: false });
  });

  it("on a Final plan nobody can edit", async () => {
    seed({ members: [lead], status: "final", reviewState: "draft" });
    expect(await viewer()).toMatchObject({ canEdit: false, canSubmit: false });
    seed({ members: [team], status: "final" });
    expect(await viewer()).toMatchObject({ canEdit: false, canSubmit: false });
  });

  it("nobody edits the plan of a ministry that doesn't write one", async () => {
    seed({ members: [lead] });
    results.ministries = { data: [{ id: M, name: "Pastor", writes_plan: false }], error: null };
    expect(await viewer()).toMatchObject({ canEdit: false, canSubmit: false });
  });
});
