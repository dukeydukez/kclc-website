import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string } | null };
let results: Record<string, Result[]> = {};
let role = "staff";
let rights: Record<string, unknown> = {};
let rpcErrors: Record<string, { code: string; message?: string }> = {};
let tableCalls: { table: string; op: string; args: unknown[] }[] = [];
const rpcCalls: { fn: string; args: unknown }[] = [];
const listFactors = vi.fn();
const OPS = ["select", "eq", "in", "not", "ilike", "limit", "order", "maybeSingle"];

function builder(table: string) {
  let key = "";
  const chain: Record<string, unknown> = {};
  for (const op of OPS) {
    chain[op] = (...args: unknown[]) => {
      tableCalls.push({ table, op, args });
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
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }), mfa: { listFactors } },
    from: (table: string) => builder(table),
    schema: () => ({
      rpc: async (fn: string, args?: unknown) => {
        rpcCalls.push({ fn, args });
        if (fn === "my_access") return { data: [{ status: "approved", church_role: role, mfa_required_from: null }], error: null };
        if (rpcErrors[fn]) return { data: null, error: rpcErrors[fn] };
        const right = rights[fn];
        if (Array.isArray(right)) return { data: right.length > 1 ? right.shift() : right[0], error: null };
        return { data: right ?? false, error: null };
      },
    }),
  }),
}));

const { loadFolder, loadLibrary, readFolderForMetadata } = await import("./load");

const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const folderRow = (ministry_id: string | null) => ({
  data: { id: FOLDER, name: "Brand & Media", ministry_id, visibility: "all", sort_order: 20 },
  error: null,
});

beforeEach(() => {
  results = {};
  role = "staff";
  rights = { can_upload_to: true, can_manage_folder: true };
  rpcErrors = {};
  tableCalls = [];
  rpcCalls.length = 0;
  listFactors.mockReset();
  listFactors.mockResolvedValue({ data: { all: [{ id: "f1", factor_type: "totp", status: "verified" }] }, error: null });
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

  it("signs every image thumbnail in one batch, as the caller, for 5 minutes, and never exposes the path", async () => {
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
    expect(createSignedUrls).toHaveBeenCalledWith([`${FOLDER}/a`, `${FOLDER}/c`], 300);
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

describe("sensitive folders", () => {
  const MINISTRY = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
  const SECRET = "Altar Call prayer list.pdf";
  const sensitiveRow = () => ({
    data: { id: FOLDER, name: "Altar Call", ministry_id: MINISTRY, visibility: "ministry", sort_order: 0, sensitive: true },
    error: null,
  });
  const fileRow = (id: string, mime: string, folder = FOLDER) => ({
    id, folder_id: folder, name: SECRET, size_bytes: 10, mime, uploaded_by: null,
    created_at: "2026-12-01T12:00:00Z", storage_path: `${folder}/${id}`,
  });
  const UNTIL = "2026-12-16T20:42:00+00:00";

  it("returns locked, without reading files or logging, when there's no current unlock", async () => {
    results["folders.select"] = [sensitiveRow()];
    const out = await loadFolder(FOLDER);
    expect(out).toMatchObject({ kind: "locked", folder: { id: FOLDER, sensitive: true }, hasFactor: true });
    expect(tableCalls.some((c) => c.table === "files")).toBe(false);
    expect(rpcCalls.some((c) => c.fn === "log_sensitive_access")).toBe(false);
  });

  it("locked reports hasFactor false without a verified TOTP factor", async () => {
    results["folders.select"] = [sensitiveRow()];
    listFactors.mockResolvedValue({ data: { all: [{ id: "f1", factor_type: "totp", status: "unverified" }] }, error: null });
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "locked", hasFactor: false });
  });

  it("logs folder_open before reading files when unlocked, and carries lockAt", async () => {
    results["folders.select"] = [sensitiveRow()];
    rights.current_unlock_until = UNTIL;
    results["files.select"] = [{ data: [], error: null }];
    const out = await loadFolder(FOLDER);
    expect(out).toMatchObject({ kind: "ok", data: { lockAt: UNTIL } });
    expect(rpcCalls.find((c) => c.fn === "log_sensitive_access")?.args).toEqual({
      p_kind: "folder_open", p_folder: FOLDER, p_file: null, p_path: null,
    });
    expect(rpcCalls.findIndex((c) => c.fn === "log_sensitive_access")).toBeGreaterThan(-1);
  });

  it("returns error, not files, when the open log fails", async () => {
    results["folders.select"] = [sensitiveRow()];
    rights.current_unlock_until = UNTIL;
    rpcErrors.log_sensitive_access = { code: "42501", message: "this folder is locked" };
    results["files.select"] = [{ data: [fileRow("a", "application/pdf")], error: null }];
    expect(await loadFolder(FOLDER)).toEqual({ kind: "error" });
    expect(tableCalls.some((c) => c.table === "files")).toBe(false);
  });

  it("shows the code screen, not an error, when the unlock ends while the page loads", async () => {
    results["folders.select"] = [sensitiveRow()];
    rights.current_unlock_until = [UNTIL, null];
    rpcErrors.log_sensitive_access = { code: "42501", message: "this folder is locked" };
    const out = await loadFolder(FOLDER);
    expect(out).toMatchObject({ kind: "locked", folder: { id: FOLDER }, hasFactor: true });
    expect(rpcCalls.filter((c) => c.fn === "current_unlock_until")).toHaveLength(2);
    expect(tableCalls.some((c) => c.table === "files")).toBe(false);
  });

  // portal.my_view_state() for a Super Admin viewing as Celine, who has no factor.
  const viewingCeline = (mfaEnrolled: boolean) => [
    [
      {
        status: "approved", church_role: "super_admin", mfa_required_from: null, details_answered_at: "2026-12-01T12:00:00Z",
        sensitive_member: true, viewing_as_id: "11111111-1111-4111-8111-111111111111", viewing_as_name: "Celine Robinson",
        viewing_as_role: "staff", viewing_as_ministries: ["Intercession"], viewing_as_mfa_enrolled: mfaEnrolled,
        view_expires_at: "2026-12-27T18:30:00Z",
      },
    ],
  ];

  it("while viewing, hasFactor is the person's, never the admin's own factors", async () => {
    results["folders.select"] = [sensitiveRow()];
    rights.my_view_state = viewingCeline(false);
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "locked", hasFactor: false });
    expect(listFactors).not.toHaveBeenCalled();
    results["folders.select"] = [sensitiveRow()];
    rights.my_view_state = viewingCeline(true);
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "locked", hasFactor: true });
  });

  it("while viewing, the folder stays locked even with an unlock, and nothing is recorded", async () => {
    results["folders.select"] = [sensitiveRow()];
    rights.my_view_state = viewingCeline(true);
    rights.current_unlock_until = UNTIL;
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "locked" });
    expect(rpcCalls.some((c) => c.fn === "log_sensitive_access" || c.fn === "current_unlock_until")).toBe(false);
    expect(tableCalls.some((c) => c.table === "files")).toBe(false);
  });

  it("a normal folder has lockAt null and never logs", async () => {
    results["folders.select"] = [folderRow(null)];
    expect(await loadFolder(FOLDER)).toMatchObject({ kind: "ok", data: { lockAt: null } });
    expect(rpcCalls.some((c) => c.fn === "log_sensitive_access" || c.fn === "current_unlock_until")).toBe(false);
  });

  it("entriesWithThumbs signs nothing for a sensitive row", async () => {
    results["folders.select"] = [sensitiveRow()];
    rights.current_unlock_until = UNTIL;
    results["files.select"] = [{ data: [fileRow("a", "image/png")], error: null }];
    const out = await loadFolder(FOLDER);
    expect(createSignedUrls).not.toHaveBeenCalled();
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(out.data.files[0].thumbUrl).toBeUndefined();
  });

  it("loadLibrary search leaves out a sensitive folder's files", async () => {
    const OTHER = "99999999-9999-4999-8999-999999999999";
    results["folders.select"] = [{ data: [folderRow(null).data, { ...sensitiveRow().data, id: OTHER }], error: null }];
    results["files.select"] = [{ data: [], error: null }];
    await loadLibrary("prayer");
    expect(tableCalls.find((c) => c.table === "files" && c.op === "not")?.args).toEqual(["folder_id", "in", `(${OTHER})`]);
  });

  it("loadLibrary search skips the filter when no folder is sensitive", async () => {
    results["folders.select"] = [{ data: [folderRow(null).data], error: null }];
    results["files.select"] = [{ data: [], error: null }];
    await loadLibrary("prayer");
    expect(tableCalls.some((c) => c.table === "files" && c.op === "not")).toBe(false);
  });

  it("readFolderForMetadata reads id, name, sensitive and never logs", async () => {
    results["folders.select"] = [sensitiveRow()];
    expect(await readFolderForMetadata(FOLDER)).toEqual({ id: FOLDER, name: "Altar Call", sensitive: true });
    expect(tableCalls.find((c) => c.table === "folders" && c.op === "select")?.args).toEqual(["id, name, sensitive"]);
    expect(rpcCalls.some((c) => c.fn === "log_sensitive_access")).toBe(false);
    expect(await readFolderForMetadata("nope")).toBeNull();
  });

  it("guard: failure paths log no folder or file name", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    results["folders.select"] = [sensitiveRow(), sensitiveRow()];
    rights.current_unlock_until = UNTIL;
    rpcErrors.log_sensitive_access = { code: "42501", message: "Altar Call" };
    await loadFolder(FOLDER);
    rpcErrors = { current_unlock_until: { code: "500", message: SECRET } };
    await loadFolder(FOLDER);
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/Altar Call/);
  });
});
