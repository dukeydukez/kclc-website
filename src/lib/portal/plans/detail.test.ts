import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

type Result = { data?: unknown; error: { code?: string } | null };
let results: Record<string, Result> = {};
let role = "staff";
let approver = false;
let aal2 = false;
let aalCalls = 0;
let aalFails = false;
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
      rpc: async (name: string) => {
        if (name === "can_approve_plans") return { data: approver, error: null };
        if (name === "session_aal2") {
          aalCalls += 1;
          return aalFails ? { data: null, error: { code: "57014" } } : { data: aal2, error: null };
        }
        return { data: [{ status: "approved", church_role: role }], error: null };
      },
    }),
  }),
}));

const { loadPlanDetail, planPageView } = await import("./detail");

const M = "22222222-2222-4222-8222-222222222222";
const SNAP = "33333333-3333-4333-8333-333333333333";

const snapshot = {
  id: SNAP,
  number: 1,
  round: "initial",
  submitted_at: "2026-12-20T15:00:00Z",
  content: { leader: "Ada" },
  submitted_by: "u2",
  entered_for_ministry: false,
};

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
  aal2 = false;
  aalCalls = 0;
  aalFails = false;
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
      latestSnapshot: {
        id: SNAP,
        number: 1,
        round: "initial",
        submittedAt: "2026-12-20T15:00:00Z",
        content: { leader: "Ada" },
        enteredForMinistry: false,
        submittedByName: "Former staff",
      },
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
    expect(await viewer()).toMatchObject({
      canEdit: true,
      canSubmit: false,
      submitsPlan: false,
      canEnter: false,
      canSubmitAsEntry: false,
      canReview: false,
      canFinalize: false,
      canReopen: false,
    });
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

  it("nobody reviews the plan of a ministry that doesn't write one, so no comment form shows where the database refuses it", async () => {
    role = "leadership";
    approver = true;
    seed({ members: [otherLead] });
    results.ministries = { data: [{ id: M, name: "Pastor", writes_plan: false }], error: null };
    expect(await viewer()).toMatchObject({ canReview: false });
  });

  it("names the submitter and says when an admin entered the plan for the ministry", async () => {
    seed({ members: [otherLead] });
    results.plan_snapshots = { data: [{ ...snapshot, submitted_by: "a1", entered_for_ministry: true }], error: null };
    results.profiles = { data: [{ id: "a1", full_name: "Grace Admin" }], error: null };
    const out = await loadPlanDetail(M);
    if (out.kind !== "ok") throw new Error(out.kind);
    expect(out.data.latestSnapshot).toMatchObject({ enteredForMinistry: true, submittedByName: "Grace Admin" });
  });

  describe("admins entering a plan from its Word form", () => {
    it("an admin at aal2 outside the ministry can enter and submit as an entry, but doesn't edit as a member", async () => {
      role = "admin";
      aal2 = true;
      seed({ members: [otherLead], status: "not_started", reviewState: "draft", withSnapshot: false });
      expect(await viewer()).toMatchObject({
        canEnter: true,
        canSubmitAsEntry: true,
        submitsPlan: true,
        canEdit: false,
        canSubmit: false,
        canReview: true,
        needsSecondSignIn: false,
      });
    });

    it("a super admin at aal2 can enter too", async () => {
      role = "super_admin";
      aal2 = true;
      seed({ members: [otherLead], reviewState: "revising" });
      expect(await viewer()).toMatchObject({ canEnter: true, canSubmitAsEntry: true });
    });

    it("follows the lead's state rules: no submit while with reviewers, nothing on a Final plan or a non-planning ministry", async () => {
      role = "admin";
      aal2 = true;
      seed({ members: [otherLead], reviewState: "with_reviewers" });
      expect(await viewer()).toMatchObject({ canEnter: true, canSubmitAsEntry: false, submitsPlan: true });
      seed({ members: [otherLead], status: "final", reviewState: "draft" });
      expect(await viewer()).toMatchObject({ canEnter: false, canSubmitAsEntry: false, submitsPlan: false, needsSecondSignIn: false });
      seed({ members: [otherLead] });
      results.ministries = { data: [{ id: M, name: "Pastor", writes_plan: false }], error: null };
      expect(await viewer()).toMatchObject({ canEnter: false, canEdit: false, needsSecondSignIn: false });
    });

    it("an admin at aal1 reads the plan and is asked to finish two-step sign-in", async () => {
      role = "admin";
      seed({ members: [otherLead], reviewState: "draft" });
      expect(await viewer()).toMatchObject({ canEnter: false, canSubmitAsEntry: false, canEdit: false, canSubmit: false, needsSecondSignIn: true });
    });

    it("a failed aal check counts as aal1", async () => {
      role = "admin";
      aal2 = true;
      aalFails = true;
      seed({ members: [otherLead], reviewState: "draft" });
      expect(await viewer()).toMatchObject({ canEnter: false, canEdit: false, needsSecondSignIn: true });
    });

    it("an admin who is a team member writes as a member, and submits through the admin route at aal2", async () => {
      role = "admin";
      aal2 = true;
      seed({ members: [team, otherLead], reviewState: "draft" });
      expect(await viewer()).toMatchObject({ canEnter: false, canEdit: true, canSubmit: true, submitsPlan: true, needsSecondSignIn: false });
      // While the plan is with reviewers they still submit through the admin route later, so no lead-only hint.
      seed({ members: [team, otherLead], reviewState: "with_reviewers" });
      expect(await viewer()).toMatchObject({ canEdit: true, canSubmit: false, submitsPlan: true });
      aal2 = false;
      seed({ members: [team, otherLead], reviewState: "draft" });
      expect(await viewer()).toMatchObject({ canEnter: false, canEdit: true, canSubmit: false, submitsPlan: false, needsSecondSignIn: false });
    });

    it("leadership and staff never enter, and only admins trigger the aal check", async () => {
      role = "leadership";
      aal2 = true;
      seed({ members: [otherLead], reviewState: "draft" });
      expect(await viewer()).toMatchObject({ canEnter: false, canEdit: false, needsSecondSignIn: false });
      role = "staff";
      expect(await viewer()).toMatchObject({ canEnter: false, canEdit: false });
      expect(aalCalls).toBe(0);
    });
  });
});

describe("planPageView", () => {
  const v = { canEdit: false, canEnter: false };
  it("members get the editor, whatever the mode", () => {
    expect(planPageView({ ...v, canEdit: true }, undefined, false)).toBe("edit");
    expect(planPageView({ ...v, canEdit: true }, "enter", true)).toBe("edit");
  });
  it("members read the submitted plan with mode=submitted once a snapshot exists", () => {
    expect(planPageView({ ...v, canEdit: true }, "submitted", true)).toBe("read");
    expect(planPageView({ ...v, canEdit: true }, "submitted", false)).toBe("edit");
    expect(planPageView({ ...v, canEdit: true }, ["submitted"], true)).toBe("edit");
  });
  it("an admin who can enter reads by default and enters only with mode=enter", () => {
    expect(planPageView({ ...v, canEnter: true }, undefined, false)).toBe("read");
    expect(planPageView({ ...v, canEnter: true }, "other", false)).toBe("read");
    expect(planPageView({ ...v, canEnter: true }, ["enter"], false)).toBe("read");
    expect(planPageView({ ...v, canEnter: true }, "enter", false)).toBe("enter");
  });
  it("mode=enter without canEnter is ignored", () => {
    expect(planPageView(v, "enter", true)).toBe("read");
  });
});
