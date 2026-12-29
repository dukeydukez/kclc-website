import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/portal/view-as/viewer", () => ({
  getPortalViewer: async () => ({ uid: UID, realUid: UID, viewingAs: null }),
  serviceRoleRefusal: async () => null,
}));

// The sensitive record and unlock reads, as spies: a viewer must never reach them.
const isSensitiveFolder = vi.fn();
const recordSensitive = vi.fn();
const unlockUntil = vi.fn();
vi.mock("./record", () => ({ isSensitiveFolder, recordSensitive, unlockUntil, logSensitive: vi.fn() }));

// The caller's own client, shaped like RLS: a table queues a row, or no row
// when the person can't see it. Storage signs whatever path it's given.
type Result = { data: unknown; error: { code?: string } | null };
let rows: Record<string, Result[]> = {};
let rights: Record<string, boolean> = {};
const createSignedUrl = vi.fn();
const rpc = vi.fn();

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "maybeSingle"]) chain[op] = () => chain;
  chain.then = (resolve: (r: Result) => void) => resolve(rows[table]?.shift() ?? { data: null, error: null });
  return chain;
}

const supabase = {
  from: (table: string) => builder(table),
  schema: () => ({ rpc: (fn: string, args: unknown) => rpc(fn, args) }),
  storage: { from: () => ({ createSignedUrl }) },
};
const caller = { supabase, uid: "", admin: false, superAdmin: false, leadership: false } as never;

vi.mock("./session", () => ({
  BUCKET: "portal-files",
  filesCaller: async () => caller,
  logFilesFailure: vi.fn(),
}));

const UID = "11111111-1111-4111-8111-111111111111";
const FILE = "22222222-2222-4222-8222-222222222222";
const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const PATH = `${FOLDER}/abc-plan.pdf`;
const FORUM_PATH = "forum/33333333-3333-4333-8333-333333333333/abc-a.pdf";

const { fileLink } = await import("./link");
const { SENSITIVE_CLOSED } = await import("./copy");
const { downloadUrl } = await import("./actions");

const fileRow = (mime = "application/pdf") => ({
  data: { id: FILE, folder_id: FOLDER, storage_path: PATH, name: "Plan (v2).pdf", mime },
  error: null,
});

beforeEach(() => {
  rows = {};
  rights = { can_see_folder: true };
  isSensitiveFolder.mockReset().mockResolvedValue(false);
  recordSensitive.mockReset().mockResolvedValue("limit");
  unlockUntil.mockReset().mockResolvedValue(null);
  rpc.mockReset().mockImplementation(async (fn: string) => ({ data: rights[fn] ?? null, error: null }));
  createSignedUrl.mockReset().mockResolvedValue({ data: { signedUrl: "https://signed" }, error: null });
});

describe("fileLink", () => {
  it("viewing: a library file the person can see signs a view link", async () => {
    rows.files = [fileRow()];
    const out = await fileLink(caller, { source: "library", id: FILE, kind: "view" }, { viewing: true });
    expect(out).toEqual({ ok: true, url: "https://signed" });
    expect(createSignedUrl).toHaveBeenCalledWith(PATH, 60);
    expect(rpc).toHaveBeenCalledWith("can_see_folder", { folder: FOLDER });
  });

  it("viewing: a file the person can't see returns NOT_FOUND", async () => {
    rows.files = [{ data: null, error: null }];
    const out = await fileLink(caller, { source: "library", id: FILE, kind: "download", folderId: FOLDER }, { viewing: true });
    expect(out).toEqual({ ok: false, error: "We couldn’t find that file." });
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(unlockUntil).not.toHaveBeenCalled();
  });

  it("viewing: a sensitive folder file returns SENSITIVE_CLOSED and never calls recordSensitive or the unlock", async () => {
    rows.files = [fileRow()];
    isSensitiveFolder.mockResolvedValue(true);
    const onSensitive = vi.fn();
    for (const kind of ["view", "download"] as const) {
      rows.files = [fileRow()];
      const out = await fileLink(caller, { source: "library", id: FILE, kind, folderId: FOLDER }, { viewing: true, onSensitive });
      expect(out).toEqual({ ok: false, error: SENSITIVE_CLOSED });
    }
    expect(SENSITIVE_CLOSED).toBe("This folder is sensitive. Its files stay closed while viewing.");
    expect(recordSensitive).not.toHaveBeenCalled();
    expect(unlockUntil).not.toHaveBeenCalled();
    expect(onSensitive).not.toHaveBeenCalled();
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("viewing: a forum attachment the person can see signs a download link", async () => {
    rows.forum_attachments = [{ data: { id: FILE, storage_path: FORUM_PATH, name: "Plan (v2).pdf", mime: "application/pdf" }, error: null }];
    const out = await fileLink(caller, { source: "forum", id: FILE, kind: "download" }, { viewing: true });
    expect(out).toEqual({ ok: true, url: "https://signed" });
    expect(createSignedUrl).toHaveBeenCalledWith(FORUM_PATH, 60, { download: "Plan (v2).pdf" });
  });

  it("viewing: view of a non-previewable mime returns NO_PREVIEW", async () => {
    rows.files = [fileRow("application/msword")];
    const out = await fileLink(caller, { source: "library", id: FILE, kind: "view" }, { viewing: true });
    expect(out).toEqual({ ok: false, error: "This file can’t be previewed. Download it instead." });
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("viewing: a library file whose stored copy is gone reads as not found", async () => {
    const missing = { data: null, error: { status: 400, message: "Object not found" } };
    for (const kind of ["view", "download"] as const) {
      rows.files = [fileRow()];
      createSignedUrl.mockResolvedValueOnce(missing);
      const out = await fileLink(caller, { source: "library", id: FILE, kind }, { viewing: true });
      expect(out).toEqual({ ok: false, error: "We couldn’t find that file." });
    }
  });

  it("viewing: a forum attachment whose stored copy is gone reads as not found", async () => {
    rows.forum_attachments = [{ data: { id: FILE, storage_path: FORUM_PATH, name: "a.pdf", mime: "application/pdf" }, error: null }];
    createSignedUrl.mockResolvedValueOnce({ data: null, error: { code: "NoSuchKey" } });
    const out = await fileLink(caller, { source: "forum", id: FILE, kind: "download" }, { viewing: true });
    expect(out).toEqual({ ok: false, error: "We couldn’t find that file." });
  });

  it("guard: viewing, a storage outage still reads as try again", async () => {
    rows.files = [fileRow()];
    createSignedUrl.mockResolvedValueOnce({ data: null, error: { status: 503, message: "unavailable" } });
    const out = await fileLink(caller, { source: "library", id: FILE, kind: "view" }, { viewing: true });
    expect(out.ok).toBe(false);
    expect((out as { error: string }).error).not.toBe("We couldn’t find that file.");
  });

  it("not viewing: a file whose stored copy is gone also reads as not found", async () => {
    const missing = { data: null, error: { status: 400, message: "Object not found" } };
    for (const kind of ["view", "download"] as const) {
      rows.files = [fileRow()];
      createSignedUrl.mockResolvedValueOnce(missing);
      const out = await fileLink(caller, { source: "library", id: FILE, kind }, { viewing: false });
      expect(out).toEqual({ ok: false, error: "We couldn’t find that file." });
    }
    rows.forum_attachments = [{ data: { id: FILE, storage_path: FORUM_PATH, name: "a.pdf", mime: "application/pdf" }, error: null }];
    createSignedUrl.mockResolvedValueOnce(missing);
    const forum = await fileLink(caller, { source: "forum", id: FILE, kind: "download" }, { viewing: false });
    expect(forum).toEqual({ ok: false, error: "We couldn’t find that file." });
  });

  it("guard: not viewing, a storage outage still reads as try again", async () => {
    rows.files = [fileRow()];
    createSignedUrl.mockResolvedValueOnce({ data: null, error: { status: 503, message: "unavailable" } });
    const out = await fileLink(caller, { source: "library", id: FILE, kind: "view" }, { viewing: false });
    expect(out.ok).toBe(false);
    expect((out as { error: string }).error).not.toBe("We couldn’t find that file.");
  });

  it("guard: not viewing, a sensitive file still goes through recordSensitive", async () => {
    rows.files = [fileRow()];
    isSensitiveFolder.mockResolvedValue(true);
    const out = await downloadUrl(FILE, FOLDER);
    expect(recordSensitive).toHaveBeenCalledWith(caller, "download", FOLDER, FILE);
    expect(out).toEqual({
      ok: false,
      error: "That’s as many files as one unlock allows. Lock the folder, then enter your code again to keep going.",
    });
    expect(createSignedUrl).not.toHaveBeenCalled();
  });
});
