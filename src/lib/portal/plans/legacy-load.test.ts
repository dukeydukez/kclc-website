import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

type Result = { data?: unknown; error: { code?: string } | null };
let results: Record<string, Result> = {};
let role = "staff";
let signedIn = true;
const OPS = ["select", "eq", "in", "not", "order", "limit"];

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
    schema: () => ({ rpc: async () => ({ data: [{ status: "approved", church_role: role }], error: null }) }),
  }),
}));

const { loadLegacyPlanBoard } = await import("./legacy-load");

beforeEach(() => {
  results = {};
  role = "staff";
  signedIn = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadLegacyPlanBoard", () => {
  it("is signed_out without a session", async () => {
    signedIn = false;
    expect(await loadLegacyPlanBoard()).toEqual({ kind: "signed_out" });
  });

  it("is not_found for staff who lead no ministry", async () => {
    expect(await loadLegacyPlanBoard()).toEqual({ kind: "not_found" });
  });

  it("fails closed when a read errors", async () => {
    role = "leadership";
    results.ministry_plans = { data: null, error: { code: "57014" } };
    expect(await loadLegacyPlanBoard()).toEqual({ kind: "error" });
  });

  it("builds a lead's board from the rows RLS returns", async () => {
    results = {
      ministry_members: { data: [{ ministry_id: "m1" }], error: null },
      ministries: { data: [{ id: "m1", name: "Youth", sort_order: 1 }], error: null },
      ministry_plans: { data: [{ ministry_id: "m1", status: "initial", file_id: "f1", updated_at: "2026-12-14T15:00:00Z", updated_by: "u1" }], error: null },
      folders: { data: [{ id: "fo1", ministry_id: "m1" }], error: null },
      files: { data: [{ id: "f1", name: "Youth plan.pdf", folder_id: "fo1" }], error: null },
      profiles: { data: [{ id: "u1", full_name: "Ada Mensah" }], error: null },
    };
    const out = await loadLegacyPlanBoard();
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data.canSeeAll).toBe(false);
    expect(out.data.rows[0]).toMatchObject({ ministryName: "Youth", editable: true, file: { id: "f1", name: "Youth plan.pdf" }, updatedByName: "Ada Mensah" });
  });
});
