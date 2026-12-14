import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string } | null };
let results: Record<string, Result[]> = {};
let role = "staff";
let rights: Record<string, boolean> = {};
const OPS = ["select", "eq", "in", "ilike", "limit", "order", "maybeSingle"];

function builder(table: string) {
  let key = "";
  const chain: Record<string, unknown> = {};
  for (const op of OPS) {
    chain[op] = () => {
      if (!key) key = `${table}.${op}`;
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(results[key]?.shift() ?? { data: [], error: null }).then(resolve, reject);
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    from: (table: string) => builder(table),
    schema: () => ({
      rpc: async (fn: string) =>
        fn === "my_access"
          ? { data: [{ status: "approved", church_role: role, mfa_required_from: null }], error: null }
          : { data: rights[fn] ?? false, error: null },
    }),
  }),
}));

const { loadFolder, loadLibrary } = await import("./load");

const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const folderRow = (ministry_id: string | null) => ({
  data: { id: FOLDER, name: "Brand & Media", ministry_id, visibility: "all", sort_order: 20 },
  error: null,
});

beforeEach(() => {
  results = {};
  role = "staff";
  rights = { can_upload_to: true, can_manage_folder: true };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadFolder", () => {
  it("church-wide folder: a non-admin gets no delete control and the ask-an-admin note", async () => {
    role = "leadership";
    results["folders.select"] = [folderRow(null)];
    const out = await loadFolder(FOLDER);
    expect(out).toMatchObject({ kind: "ok", data: { canDelete: false, deleteNote: "Ask an admin to remove this file." } });
  });

  it("church-wide folder: an admin can delete", async () => {
    role = "admin";
    results["folders.select"] = [folderRow(null)];
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "ok", data: { canDelete: true, deleteNote: null } });
  });

  it("church-wide folder: canUpload is the database's answer, so a ministry lead with no leadership role gets the form", async () => {
    role = "staff";
    results["folders.select"] = [folderRow(null), folderRow(null)];
    rights.can_upload_to = true;
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "ok", data: { canUpload: true, canDelete: false } });
    rights.can_upload_to = false;
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "ok", data: { canUpload: false } });
  });

  it("ministry folder follows can_manage_folder", async () => {
    results["folders.select"] = [folderRow("7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d")];
    rights.can_manage_folder = false;
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "ok", data: { canDelete: false, deleteNote: null } });
  });

  it("a folder RLS hides, or a bad id, is not found", async () => {
    results["folders.select"] = [{ data: null, error: null }];
    expect(await loadFolder(FOLDER)).toEqual({ kind: "not_found" });
    expect(await loadFolder("nope")).toEqual({ kind: "not_found" });
  });

  it("fails closed on a read error", async () => {
    results["folders.select"] = [{ data: null, error: { code: "500" } }];
    expect(await loadFolder(FOLDER)).toEqual({ kind: "error" });
  });
});

describe("loadLibrary", () => {
  it("lists folders without search, and fails closed on error", async () => {
    results["folders.select"] = [{ data: [folderRow(null).data], error: null }, { data: null, error: { code: "x" } }];
    const ok = await loadLibrary("");
    expect(ok).toMatchObject({ kind: "ok", data: { results: null } });
    expect(await loadLibrary("")).toEqual({ kind: "error" });
  });
});
