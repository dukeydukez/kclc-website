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

const createSignedUrls = vi.fn();
const storageFrom = vi.fn(() => ({ createSignedUrls }));

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    storage: { from: storageFrom },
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
  createSignedUrls.mockReset();
  storageFrom.mockClear();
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

describe("thumbnails", () => {
  const row = (id: string, mime: string) => ({
    id, folder_id: FOLDER, name: `${id}.x`, size_bytes: 10, mime, uploaded_by: null,
    created_at: "2026-12-01T12:00:00Z", storage_path: `${FOLDER}/${id}`,
  });

  it("signs every image thumbnail in one batch, as the caller, for 60 seconds, and never exposes the path", async () => {
    results["folders.select"] = [folderRow(null)];
    results["files.select"] = [{ data: [row("a", "image/png"), row("b", "application/pdf"), row("c", "image/jpeg")], error: null }];
    createSignedUrls.mockResolvedValue({
      data: [
        { path: `${FOLDER}/a`, signedUrl: "https://signed/a", error: null },
        { path: `${FOLDER}/c`, signedUrl: "https://signed/c", error: null },
      ],
      error: null,
    });
    const out = await loadFolder(FOLDER);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith([`${FOLDER}/a`, `${FOLDER}/c`], 60);
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(out.data.files.map((f) => [f.id, f.thumbUrl, f.preview])).toEqual([
      ["a", "https://signed/a", "image"],
      ["b", undefined, "pdf"],
      ["c", "https://signed/c", "image"],
    ]);
    expect(JSON.stringify(out)).not.toContain("storage_path");
  });

  it("skips signing when there are no images", async () => {
    results["folders.select"] = [folderRow(null)];
    results["files.select"] = [{ data: [row("b", "application/pdf")], error: null }];
    await loadFolder(FOLDER);
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it("keeps the list, without thumbnails, when signing fails", async () => {
    results["folders.select"] = [folderRow(null)];
    results["files.select"] = [{ data: [row("a", "image/png")], error: null }];
    createSignedUrls.mockResolvedValue({ data: null, error: { message: "denied" } });
    const out = await loadFolder(FOLDER);
    expect(out).toMatchObject({ kind: "ok" });
    if (out.kind === "ok") expect(out.data.files[0].thumbUrl).toBeUndefined();
  });

  it("signs thumbnails for search results too", async () => {
    results["folders.select"] = [{ data: [folderRow(null).data], error: null }];
    results["files.select"] = [{ data: [row("a", "image/webp")], error: null }];
    createSignedUrls.mockResolvedValue({ data: [{ path: `${FOLDER}/a`, signedUrl: "https://signed/a", error: null }], error: null });
    const out = await loadLibrary("a");
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(out.data.results?.[0].thumbUrl).toBe("https://signed/a");
  });
});
