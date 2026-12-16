import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Call = { table: string; op: string; args: unknown[] };
let calls: Call[] = [];
let tables: Record<string, { data: unknown; error: { code?: string } | null }> = {};
let gates: Record<string, boolean> = {};

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "order", "limit", "eq", "lt"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: unknown) => void) => resolve(tables[table] ?? { data: [], error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    from: (t: string) => builder(t),
    schema: () => ({ rpc: async (name: string) => ({ data: gates[name] ?? false, error: null }) }),
  }),
}));

const { loadSensitiveAccess, SENSITIVE_ACCESS_PAGE } = await import("./sensitive-access-load");

const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const row = (id: number) => ({
  id,
  at: "2026-12-16T20:27:00Z",
  actor_name: "Odette Fraser",
  kind: "download",
  folder_name: "Altar Call",
  file_name: "names.pdf",
});
const ops = (op: string) => calls.filter((c) => c.table === "sensitive_access_log" && c.op === op).map((c) => c.args);

beforeEach(() => {
  calls = [];
  gates = { can_manage_people: true };
  tables = {
    sensitive_access_log: { data: [row(300), row(299)], error: null },
    folders: { data: [{ id: FOLDER, name: "Altar Call" }], error: null },
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadSensitiveAccess", () => {
  it("refuses a content admin before reading the record", async () => {
    gates = { can_administer: true, can_manage_people: false };
    expect(await loadSensitiveAccess({})).toMatchObject({ kind: "forbidden", superOnly: true, superAdmin: false });
    expect(calls).toEqual([]);
  });

  it("reads the snapshot columns newest first by id, one page plus one to know if there's more", async () => {
    const load = await loadSensitiveAccess({});
    expect(ops("select")).toEqual([["id, at, actor_name, kind, folder_name, file_name"]]);
    expect(ops("order")).toEqual([["id", { ascending: false }]]);
    expect(ops("limit")).toEqual([[SENSITIVE_ACCESS_PAGE + 1]]);
    expect(ops("lt")).toEqual([]);
    expect(load).toMatchObject({ kind: "ok", superAdmin: true });
    if (load.kind !== "ok") throw new Error("expected ok");
    expect(load.data.entries.map((e) => e.id)).toEqual([300, 299]);
    expect(load.data.older).toBeNull();
    expect(load.data.folders).toEqual([{ id: FOLDER, name: "Altar Call" }]);
  });

  it("pages by id: before is a keyset and a full page gives the next cursor", async () => {
    expect(SENSITIVE_ACCESS_PAGE).toBe(100);
    const full = Array.from({ length: SENSITIVE_ACCESS_PAGE + 1 }, (_, i) => row(500 - i));
    tables.sensitive_access_log = { data: full, error: null };
    const load = await loadSensitiveAccess({ before: "501", folderId: FOLDER });
    expect(ops("lt")).toEqual([["id", 501]]);
    expect(ops("eq")).toEqual([["folder_id", FOLDER]]);
    if (load.kind !== "ok") throw new Error("expected ok");
    expect(load.data.entries).toHaveLength(SENSITIVE_ACCESS_PAGE);
    expect(load.data.older).toBe(401);
    expect(load.data.folderId).toBe(FOLDER);
  });

  it("rejects a folder filter that isn't a uuid, and a bad cursor, before any read", async () => {
    expect(await loadSensitiveAccess({ folderId: "Altar Call" })).toMatchObject({ kind: "error" });
    expect(await loadSensitiveAccess({ before: "-1" })).toMatchObject({ kind: "error" });
    expect(calls).toEqual([]);
  });

  it("guard: fails closed on a read error", async () => {
    tables.sensitive_access_log = { data: null, error: { code: "42501" } };
    expect(await loadSensitiveAccess({})).toMatchObject({ kind: "error" });
  });
});
