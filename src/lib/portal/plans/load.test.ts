import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

type Result = { data?: unknown; error: { code?: string } | null };
let results: Record<string, Result> = {};
let role = "staff";
let approver = false;
let aal2 = false;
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
          : name === "session_aal2"
            ? { data: aal2, error: null }
            : { data: [{ status: "approved", church_role: role }], error: null },
    }),
  }),
}));

const { loadPlanBoard } = await import("./load");

const MINISTRIES = [
  { id: "m2", name: "Worship", sort_order: 2, writes_plan: true },
  { id: "m1", name: "Youth", sort_order: 1, writes_plan: true },
  { id: "m9", name: "Pastor", sort_order: 9, writes_plan: false },
  { id: "m3", name: "Outreach", sort_order: 3, writes_plan: true },
];
const plan = (id: string) => ({ ministry_id: id, status: "not_started", review_state: "draft", submitted_at: null });

beforeEach(() => {
  results = {};
  role = "staff";
  approver = false;
  aal2 = false;
  signedIn = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadPlanBoard", () => {
  it("is signed_out without a session", async () => {
    signedIn = false;
    expect(await loadPlanBoard()).toEqual({ kind: "signed_out" });
  });

  it("is not_found for staff in no planning ministry", async () => {
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_members = { data: [{ ministry_id: "m9", role: "lead" }], error: null };
    expect(await loadPlanBoard()).toEqual({ kind: "not_found" });
  });

  it("redirects the lead of one planning ministry to their plan", async () => {
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_members = { data: [{ ministry_id: "m1", role: "lead" }], error: null };
    expect(await loadPlanBoard()).toEqual({ kind: "redirect", to: "/portal/plans/m1" });
  });

  it("gives a writer in several planning ministries a board of their own rows", async () => {
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_members = { data: [{ ministry_id: "m3", role: "team" }, { ministry_id: "m1", role: "lead" }], error: null };
    results.ministry_plans = { data: [plan("m1"), plan("m3")], error: null };
    const out = await loadPlanBoard();
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data.rows.map((r) => r.ministryId)).toEqual(["m1", "m3"]);
  });

  it("gives leadership every writes_plan ministry in sort_order", async () => {
    role = "leadership";
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_plans = { data: ["m3", "m9", "m1", "m2"].map(plan), error: null };
    results.plan_dates = { data: [{ initial_due: "2027-01-11", revised_due: null, board_signoff: null }], error: null };
    const out = await loadPlanBoard();
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data.rows.map((r) => r.name)).toEqual(["Youth", "Worship", "Outreach"]);
    expect(out.data.dates.lines).toEqual(["Initial plans due January 11, 2027"]);
  });

  it("gives an approver the whole board", async () => {
    role = "admin";
    approver = true;
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_plans = { data: ["m1", "m2", "m3"].map(plan), error: null };
    results.plan_snapshots = {
      data: [
        { ministry_id: "m1", number: 2, content: { spending: "Yes", budgetLines: [{ costCents: 500 }] } },
        { ministry_id: "m1", number: 1, content: { spending: "Yes", budgetLines: [{ costCents: 100 }] } },
      ],
      error: null,
    };
    const out = await loadPlanBoard();
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data.rows).toHaveLength(3);
    expect(out.data.rows[0].budgetCents).toBe(500);
  });

  it("counts a saved draft's finished sections, and a draft it can't read as none", async () => {
    role = "admin";
    approver = true;
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_plans = {
      data: [
        { ...plan("m1"), draft_saved_at: "2026-12-15T14:30:00Z", content: { leader: "Grace", email: "media@kclcministries.org", datePrepared: "2026-12-15" } },
        { ...plan("m2"), draft_saved_at: "2026-12-15T14:30:00Z", content: { spending: "Maybe" } },
        plan("m3"),
      ],
      error: null,
    };
    const out = await loadPlanBoard();
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    const byId = Object.fromEntries(out.data.rows.map((r) => [r.ministryId, r]));
    expect(byId.m1.progress).toEqual({ done: 1, total: 10, sections: [true, ...Array(9).fill(false)] });
    expect(byId.m1.label).toBe("Draft in progress");
    expect(byId.m2.progress).toEqual({ done: 0, total: 10, sections: Array(10).fill(false) });
    expect(byId.m3.label).toBe("Not started");
  });

  it("gives an admin at aal2 the Word form entry on open plans outside their own groups", async () => {
    role = "admin";
    aal2 = true;
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_members = { data: [{ ministry_id: "m2", role: "team" }], error: null };
    results.ministry_plans = { data: [plan("m1"), plan("m2"), { ...plan("m3"), status: "final" }], error: null };
    const out = await loadPlanBoard();
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data.rows.map((r) => [r.ministryId, r.canEnter])).toEqual([
      ["m1", true],
      ["m2", false],
      ["m3", false],
    ]);
  });

  it("gives an admin no Word form entry before the second sign-in step", async () => {
    role = "admin";
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_plans = { data: ["m1", "m2", "m3"].map(plan), error: null };
    const out = await loadPlanBoard();
    expect(out.kind === "ok" && out.data.rows.some((r) => r.canEnter)).toBe(false);
  });

  it("fails closed when a read errors", async () => {
    role = "leadership";
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_plans = { data: null, error: { code: "57014" } };
    expect(await loadPlanBoard()).toEqual({ kind: "error" });
  });

  it("fails closed when a snapshot doesn't parse", async () => {
    role = "leadership";
    results.ministries = { data: MINISTRIES, error: null };
    results.ministry_plans = { data: [plan("m1")], error: null };
    results.plan_snapshots = { data: [{ ministry_id: "m1", number: 1, content: { spending: "Maybe" } }], error: null };
    expect(await loadPlanBoard()).toEqual({ kind: "error" });
  });
});
