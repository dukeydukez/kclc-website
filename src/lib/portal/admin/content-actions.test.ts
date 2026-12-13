import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string } | null; count?: number | null };
let calls: { table: string; op: string; args: unknown[] }[] = [];
let next: Result = { error: null };
const rpc = vi.fn();
const getUser = vi.fn();

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const op of ["insert", "upsert", "update", "delete", "eq"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(next);
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from: (table: string) => builder(table),
    schema: () => ({ rpc: (fn: string) => rpc(fn) }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { createFolder, deleteFolder, createKeyDate, setMinistryArchived, removeMinistryMember } = await import(
  "./content-actions"
);

const ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  calls = [];
  next = { error: null };
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "u" } }, error: null });
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("content admin actions", () => {
  it("refuse a non-admin before any table call", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await createKeyDate({ date: "2027-01-31", label: "All-staff meeting (proposed)" })).toMatchObject({ ok: false });
    expect(await deleteFolder(ID)).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("reject a leadership folder tied to a ministry before the gate", async () => {
    expect(await createFolder({ name: "Board", visibility: "leadership", ministryId: ID })).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("explain a folder that still holds files", async () => {
    next = { error: { code: "23503" } };
    expect(await deleteFolder(ID)).toEqual({ ok: false, error: "This folder still has files. Delete or move them first." });
  });

  it("archive a ministry instead of deleting it", async () => {
    next = { error: null, count: 1 };
    expect(await setMinistryArchived(ID, true)).toMatchObject({ ok: true });
    expect(calls[0]).toMatchObject({ table: "ministries", op: "update", args: [{ archived: true }, { count: "exact" }] });
    expect(calls.some((c) => c.op === "delete")).toBe(false);
  });

  it("report a removal that matched nothing", async () => {
    next = { error: null, count: 0 };
    expect(await removeMinistryMember(ID, ID)).toMatchObject({ ok: false });
  });
});
