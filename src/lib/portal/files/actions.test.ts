import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RECORD_FULL = "That’s as many files as one unlock allows. Lock the folder, then enter your code again to keep going.";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Result = { data?: unknown; error: { code?: string; message?: string; status?: number; statusCode?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

// Chainable stand-in for the query builder; each await resolves with the next
// queued result for "<table>.<first op>". Storage calls land in the same log,
// so the order of row deletes and object removals can be checked.
let calls: Call[] = [];
let results: Record<string, Result[]> = {};
let role = "staff";
let rights: Record<string, boolean> = {};
let unlockEnd: string | null = null;
let rpcErrors: Record<string, { code: string; message?: string }> = {};
const getUser = vi.fn();
const rpc = vi.fn();

const OPS = ["select", "insert", "delete", "eq", "ilike", "in", "limit", "order", "maybeSingle", "single"];

function builder(table: string) {
  let key = "";
  const chain: Record<string, unknown> = {};
  for (const op of OPS) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      if (!key) key = `${table}.${op}`;
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(results[key]?.shift() ?? { data: [], error: null });
  return chain;
}

const storageOp =
  (op: string) =>
  async (...args: unknown[]) => {
    calls.push({ table: "storage", op, args });
    return results[`storage.${op}`]?.shift() ?? { data: null, error: { message: "unqueued" } };
  };

const storage = {
  from: (bucket: string) => {
    calls.push({ table: "storage", op: "from", args: [bucket] });
    return {
      createSignedUploadUrl: storageOp("createSignedUploadUrl"),
      createSignedUrl: storageOp("createSignedUrl"),
      info: storageOp("info"),
      remove: storageOp("remove"),
    };
  },
};

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from: (table: string) => builder(table),
    storage,
    schema: (name: string) => ({ rpc: (fn: string, args?: unknown) => rpc(name, fn, args) }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// The service-role client, used only by sensitive-sign.ts for sensitive view
// and download links. Its storage calls land in the log as "adminStorage".
const createAdmin = vi.fn();
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient: () => createAdmin() }));
const adminStorage = {
  from: (bucket: string) => {
    calls.push({ table: "adminStorage", op: "from", args: [bucket] });
    return {
      createSignedUrl: async (...args: unknown[]) => {
        calls.push({ table: "adminStorage", op: "createSignedUrl", args });
        return results["adminStorage.createSignedUrl"]?.shift() ?? { data: null, error: { message: "unqueued" } };
      },
    };
  },
};

const { abandonUpload, beginUpload, deleteFile, downloadUrl, finishUpload, viewUrl } = await import("./actions");
const { storagePathFor } = await import("./rules");

const UID = "11111111-1111-4111-8111-111111111111";
const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const FILE = "22222222-2222-4222-8222-222222222222";
const POST = "44444444-4444-4444-8444-444444444444";
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const WORSHIP = "5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b";
const OTHER = "99999999-9999-4999-8999-999999999999";
const PDF = "application/pdf";
const MB = 1024 * 1024;

const ops = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);
const storageCalls = () => calls.filter((c) => c.table === "storage" && c.op !== "from");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  calls = [];
  results = {};
  role = "staff";
  rights = {
    can_upload_to: true,
    can_see_folder: true,
    can_manage_folder: true,
    can_post_to: true,
    record_upload: true,
    folder_is_sensitive: false,
    has_file_ticket: true,
  };
  createAdmin.mockReset();
  createAdmin.mockImplementation(() => ({ storage: adminStorage }));
  unlockEnd = null;
  rpcErrors = {};
  rpc.mockReset();
  rpc.mockImplementation(async (_schema: string, fn: string) => {
    calls.push({ table: "rpc", op: fn, args: [] });
    if (rpcErrors[fn]) return { data: null, error: rpcErrors[fn] };
    if (fn === "log_sensitive_access") return { data: null, error: null };
    if (fn === "current_unlock_until") return { data: unlockEnd, error: null };
    if (fn === "my_access") return { data: [{ status: "approved", church_role: role, mfa_required_from: null }], error: null };
    if (fn in rights) return { data: rights[fn], error: null };
    return { data: null, error: { message: "unknown rpc" } };
  });
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: UID } }, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("beginUpload", () => {
  it("rejects a 60 MB pdf before any rights check or signed URL (Review Focus 5)", async () => {
    const out = await beginUpload({ folderId: FOLDER, name: "report.pdf", size: 60 * MB, mime: PDF });
    expect(out).toMatchObject({ ok: false, error: "This file is over 50 MB. Upload a smaller copy." });
    expect(rpc).not.toHaveBeenCalled();
    expect(storageCalls()).toEqual([]);
  });

  it("rejects page.html sent as application/pdf, and logo.svg", async () => {
    for (const [name, mime] of [["page.html", PDF], ["logo.svg", "image/svg+xml"]]) {
      const out = await beginUpload({ folderId: FOLDER, name, size: 10, mime });
      expect(out.ok, name).toBe(false);
    }
    expect(storageCalls()).toEqual([]);
  });

  it("refuses a folder the caller can't upload to, without signing", async () => {
    rights.can_upload_to = false;
    const out = await beginUpload({ folderId: FOLDER, name: "plan.pdf", size: 10, mime: PDF });
    expect(out).toEqual({ ok: false, error: "You can’t upload to this folder." });
    expect(rpc).toHaveBeenCalledWith("portal", "can_upload_to", { folder: FOLDER });
    expect(storageCalls()).toEqual([]);
  });

  it("refuses past the hourly upload limit with plain copy, without signing", async () => {
    rights.record_upload = false;
    const out = await beginUpload({ folderId: FOLDER, name: "plan.pdf", size: 10, mime: PDF });
    expect(out).toEqual({ ok: false, error: "You’ve uploaded a lot in the last hour. Try again a little later." });
    expect(rpc).toHaveBeenCalledWith("portal", "record_upload", undefined);
    expect(storageCalls()).toEqual([]);
  });

  it("counts an upload only after the folder check passes", async () => {
    rights.can_upload_to = false;
    await beginUpload({ folderId: FOLDER, name: "plan.pdf", size: 10, mime: PDF });
    expect(rpc.mock.calls.filter((c) => c[1] === "record_upload")).toEqual([]);
  });

  it("fails closed when the upload counter errors", async () => {
    rpc.mockImplementation(async (_schema: string, fn: string) => {
      if (fn === "my_access") return { data: [{ status: "approved", church_role: role, mfa_required_from: null }], error: null };
      if (fn === "record_upload") return { data: null, error: { message: "boom" } };
      if (fn in rights) return { data: rights[fn], error: null };
      return { data: null, error: { message: "unknown rpc" } };
    });
    const out = await beginUpload({ folderId: FOLDER, name: "plan.pdf", size: 10, mime: PDF });
    expect(out.ok).toBe(false);
    expect(storageCalls()).toEqual([]);
  });

  it("signs an upload path inside the folder, never with upsert", async () => {
    results["storage.createSignedUploadUrl"] = [{ data: { signedUrl: "https://x", token: "tok", path: "p" }, error: null }];
    const out = await beginUpload({ folderId: FOLDER, name: "../Board Mins (Dec).pdf", size: 10, mime: PDF });
    const [call] = ops("storage", "createSignedUploadUrl");
    expect(call.args).toHaveLength(1);
    const path = call.args[0] as string;
    expect(path).toMatch(new RegExp(`^${FOLDER}/[0-9a-f-]{36}-Board-Mins-Dec\\.pdf$`));
    expect(out).toEqual({ ok: true, path, token: "tok" });
    expect(ops("storage", "from")[0].args).toEqual(["portal-files"]);
  });

  describe("post attachments", () => {
    const begin = { folderId: FOLDER, name: "plan.pdf", size: 10, mime: PDF, postId: POST };
    const post = (ministry_id: string | null, author_id: string) => ({ data: { id: POST, ministry_id, author_id }, error: null });
    const folder = (ministry_id: string | null) => ({ data: { id: FOLDER, ministry_id }, error: null });
    const signed = { data: { signedUrl: "https://x", token: "tok", path: "p" }, error: null };

    it("lets the post's author sign an upload into the post's ministry folder", async () => {
      results["posts.select"] = [post(YOUTH, UID)];
      results["folders.select"] = [folder(YOUTH)];
      results["storage.createSignedUploadUrl"] = [signed];
      expect((await beginUpload(begin)).ok).toBe(true);
      expect(ops("storage", "createSignedUploadUrl")).toHaveLength(1);
    });

    it("refuses a non-author lead before anything is signed or uploaded", async () => {
      role = "leadership";
      results["posts.select"] = [post(YOUTH, OTHER)];
      results["folders.select"] = [folder(YOUTH)];
      expect(await beginUpload(begin)).toEqual({ ok: false, error: "You can only attach files to your own updates." });
      expect(storageCalls()).toEqual([]);
    });

    it("matches a church-wide update to a church-wide folder, and refuses a ministry folder", async () => {
      role = "leadership";
      results["posts.select"] = [post(null, UID), post(null, UID)];
      results["folders.select"] = [folder(null), folder(YOUTH)];
      results["storage.createSignedUploadUrl"] = [signed];
      expect((await beginUpload(begin)).ok).toBe(true);
      expect((await beginUpload(begin)).ok).toBe(false);
      expect(ops("storage", "createSignedUploadUrl")).toHaveLength(1);
      expect(rpc).not.toHaveBeenCalledWith("portal", "can_post_to", expect.anything());
    });

    it("refuses a church-wide update's attachment when the caller isn't leadership (null ministry fails closed)", async () => {
      results["posts.select"] = [post(null, UID)];
      results["folders.select"] = [folder(null)];
      expect(await beginUpload(begin)).toEqual({ ok: false, error: "You can’t attach files to this update." });
      expect(storageCalls()).toEqual([]);
    });
  });

  it("asks a signed-out caller to sign in again", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const out = await beginUpload({ folderId: FOLDER, name: "plan.pdf", size: 10, mime: PDF });
    expect(out).toEqual({ ok: false, error: "Your session has ended. Sign in again to continue." });
  });
});

describe("finishUpload", () => {
  const path = storagePathFor(FOLDER, "plan.pdf");
  const input = { folderId: FOLDER, path, name: "plan.pdf", size: 2048, mime: PDF };
  const stored = (size = 2048, contentType = PDF) => ({ data: { size, contentType }, error: null });

  it("inserts the row with the stored size, the caller as uploader and the display name", async () => {
    results["storage.info"] = [stored()];
    results["files.insert"] = [{ data: { id: FILE }, error: null }];
    const out = await finishUpload(input);
    expect(out).toEqual({ ok: true, message: "Uploaded plan.pdf." });
    expect(ops("files", "insert")[0].args[0]).toEqual({
      folder_id: FOLDER,
      storage_path: path,
      name: "plan.pdf",
      size_bytes: 2048,
      mime: PDF,
      uploaded_by: UID,
      post_id: null,
    });
  });

  it("refuses a path that isn't the one issued for this folder and name", async () => {
    const other = storagePathFor(YOUTH, "plan.pdf");
    expect((await finishUpload({ ...input, path: other })).ok).toBe(false);
    expect((await finishUpload({ ...input, path: `${FOLDER}/x-plan.pdf` })).ok).toBe(false);
    expect(ops("files", "insert")).toEqual([]);
  });

  it("refuses when the stored object is over 50 MB or a different type", async () => {
    results["storage.info"] = [stored(60 * MB), stored(2048, "text/html")];
    expect((await finishUpload(input)).ok).toBe(false);
    expect((await finishUpload(input)).ok).toBe(false);
    expect(ops("files", "insert")).toEqual([]);
  });

  it("maps a database refusal without leaking its text", async () => {
    results["storage.info"] = [stored()];
    results["files.insert"] = [{ data: null, error: { code: "42501", message: "new row violates row-level security policy for table files" } }];
    const out = await finishUpload(input);
    expect(out).toEqual({ ok: false, error: "You can’t upload to this folder." });
  });

  it("removes the uploaded object as the user when the row insert fails", async () => {
    results["storage.info"] = [stored()];
    results["files.insert"] = [{ data: null, error: { code: "23505", message: "duplicate" } }];
    results["storage.remove"] = [{ data: [{ name: path }], error: null }];
    expect((await finishUpload(input)).ok).toBe(false);
    expect(ops("storage", "remove")).toEqual([{ table: "storage", op: "remove", args: [[path]] }]);
  });

  it("still returns the insert error, and logs, when that clean-up is refused", async () => {
    results["storage.info"] = [stored()];
    results["files.insert"] = [{ data: null, error: { code: "42501", message: "rls" } }];
    results["storage.remove"] = [{ data: [], error: null }];
    expect(await finishUpload(input)).toEqual({ ok: false, error: "You can’t upload to this folder." });
    expect(console.warn).toHaveBeenCalledWith("[portal] files: failed upload kept as an orphan (policy)");
  });

  it("never removes anything when the insert succeeds", async () => {
    results["storage.info"] = [stored()];
    results["files.insert"] = [{ data: { id: FILE }, error: null }];
    await finishUpload(input);
    expect(ops("storage", "remove")).toEqual([]);
  });

  describe("post attachments", () => {
    const withPost = { ...input, postId: POST };
    const post = (ministry_id: string | null, author_id = UID) => ({ data: { id: POST, ministry_id, author_id }, error: null });
    const folder = (ministry_id: string | null) => ({ data: { id: FOLDER, ministry_id }, error: null });

    beforeEach(() => {
      results["storage.info"] = [stored()];
      results["files.insert"] = [{ data: { id: FILE }, error: null }];
    });

    it("rejects a post that doesn't exist", async () => {
      results["posts.select"] = [{ data: null, error: null }];
      results["folders.select"] = [folder(YOUTH)];
      expect(await finishUpload(withPost)).toEqual({ ok: false, error: "We couldn’t find that update." });
      expect(ops("files", "insert")).toEqual([]);
    });

    it("rejects when the caller can't post to the post's ministry", async () => {
      results["posts.select"] = [post(YOUTH)];
      results["folders.select"] = [folder(YOUTH)];
      rights.can_post_to = false;
      expect((await finishUpload(withPost)).ok).toBe(false);
      expect(rpc).toHaveBeenCalledWith("portal", "can_post_to", { ministry: YOUTH });
      expect(ops("files", "insert")).toEqual([]);
    });

    it("rejects a folder from another ministry", async () => {
      results["posts.select"] = [post(YOUTH)];
      results["folders.select"] = [folder(WORSHIP)];
      expect(await finishUpload(withPost)).toEqual({
        ok: false,
        error: "Attach files from this update’s own ministry folder, or a church-wide folder for a church-wide update.",
      });
      expect(ops("files", "insert")).toEqual([]);
    });

    it("rejects a church-wide folder for a ministry post, and a ministry folder for a church-wide post", async () => {
      results["posts.select"] = [post(YOUTH), post(null)];
      results["folders.select"] = [folder(null), folder(YOUTH)];
      expect((await finishUpload(withPost)).ok).toBe(false);
      expect((await finishUpload(withPost)).ok).toBe(false);
      expect(ops("files", "insert")).toEqual([]);
    });

    it("refuses a lead or admin attaching to someone else's update, even with posting rights", async () => {
      role = "admin";
      results["posts.select"] = [post(YOUTH, OTHER)];
      results["folders.select"] = [folder(YOUTH)];
      expect(await finishUpload(withPost)).toEqual({ ok: false, error: "You can only attach files to your own updates." });
      expect(ops("files", "insert")).toEqual([]);
    });

    it("accepts a same-ministry folder and a church-wide pair", async () => {
      role = "leadership";
      results["storage.info"] = [stored(), stored()];
      results["files.insert"] = [{ data: { id: FILE }, error: null }, { data: { id: FILE }, error: null }];
      results["posts.select"] = [post(YOUTH), post(null)];
      results["folders.select"] = [folder(YOUTH), folder(null)];
      expect((await finishUpload(withPost)).ok).toBe(true);
      expect((await finishUpload(withPost)).ok).toBe(true);
      expect(ops("files", "insert").map((c) => (c.args[0] as { post_id: string }).post_id)).toEqual([POST, POST]);
    });
  });
});

describe("abandonUpload", () => {
  const path = storagePathFor(FOLDER, "plan.pdf");
  const input = { folderId: FOLDER, path, name: "plan.pdf" };

  it("never removes an object that still has a files row", async () => {
    results["files.select"] = [{ data: { id: FILE }, error: null }];
    expect((await abandonUpload(input)).ok).toBe(false);
    expect(ops("storage", "remove")).toEqual([]);
  });

  it("refuses a path from another folder", async () => {
    expect((await abandonUpload({ ...input, path: storagePathFor(YOUTH, "plan.pdf") })).ok).toBe(false);
    expect(storageCalls()).toEqual([]);
  });

  it("removes a fresh object with no row, and reports a policy refusal as a kept orphan", async () => {
    results["files.select"] = [{ data: null, error: null }, { data: null, error: null }];
    results["storage.info"] = [
      { data: { createdAt: new Date().toISOString() }, error: null },
      { data: { createdAt: new Date().toISOString() }, error: null },
    ];
    results["storage.remove"] = [{ data: [{ name: path }], error: null }, { data: [], error: null }];
    expect(await abandonUpload(input)).toEqual({ ok: true });
    expect(ops("storage", "remove")[0].args).toEqual([[path]]);
    expect((await abandonUpload(input)).ok).toBe(false);
  });

  it("leaves an object older than the two-hour upload window alone", async () => {
    results["files.select"] = [{ data: null, error: null }];
    results["storage.info"] = [{ data: { createdAt: new Date(Date.now() - 3 * 3600_000).toISOString() }, error: null }];
    expect((await abandonUpload(input)).ok).toBe(false);
    expect(ops("storage", "remove")).toEqual([]);
  });
});

describe("downloadUrl", () => {
  const path = storagePathFor(FOLDER, "plan.pdf");

  it("signs a 60-second download-only URL named after the file, without the uuid prefix", async () => {
    results["files.select"] = [
      { data: { id: FILE, folder_id: FOLDER, storage_path: path, name: "Board Mins (Dec).pdf" }, error: null },
    ];
    results["storage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
    expect(await downloadUrl(FILE)).toEqual({ ok: true, url: "https://signed" });
    expect(ops("storage", "createSignedUrl")[0].args).toEqual([path, 60, { download: "Board Mins (Dec).pdf" }]);
  });

  it("falls back to a plain attachment when the stored name is blank", async () => {
    results["files.select"] = [{ data: { id: FILE, folder_id: FOLDER, storage_path: path, name: "  " }, error: null }];
    results["storage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
    await downloadUrl(FILE);
    expect(ops("storage", "createSignedUrl")[0].args).toEqual([path, 60, { download: true }]);
  });

  it("checks folder visibility before signing and never returns the path", async () => {
    results["files.select"] = [{ data: { id: FILE, folder_id: FOLDER, storage_path: path }, error: null }];
    rights.can_see_folder = false;
    const out = await downloadUrl(FILE);
    expect(out).toEqual({ ok: false, error: "We couldn’t find that file." });
    expect(JSON.stringify(out)).not.toContain(FOLDER);
    expect(rpc).toHaveBeenCalledWith("portal", "can_see_folder", { folder: FOLDER });
    expect(ops("storage", "createSignedUrl")).toEqual([]);
  });

  it("finds nothing for a file RLS hides, or a malformed id", async () => {
    results["files.select"] = [{ data: null, error: null }];
    expect((await downloadUrl(FILE)).ok).toBe(false);
    expect((await downloadUrl("../etc")).ok).toBe(false);
    expect(ops("storage", "createSignedUrl")).toEqual([]);
  });
});

describe("viewUrl", () => {
  const path = storagePathFor(FOLDER, "plan.pdf");
  const row = (mime: string) => ({ data: { id: FILE, folder_id: FOLDER, storage_path: path, name: "plan.pdf", mime }, error: null });

  it("signs a 60-second link with no download disposition, so the browser shows it", async () => {
    results["files.select"] = [row(PDF)];
    results["storage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
    expect(await viewUrl(FILE)).toEqual({ ok: true, url: "https://signed" });
    expect(ops("storage", "createSignedUrl")[0].args).toEqual([path, 60]);
  });

  it("works for images", async () => {
    results["files.select"] = [row("image/png")];
    results["storage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
    expect((await viewUrl(FILE)).ok).toBe(true);
  });

  it("refuses a type that can't be previewed, without signing", async () => {
    results["files.select"] = [row("application/msword")];
    expect(await viewUrl(FILE)).toEqual({ ok: false, error: "This file can’t be previewed. Download it instead." });
    expect(ops("storage", "createSignedUrl")).toEqual([]);
  });

  it("checks folder visibility before signing, like download", async () => {
    results["files.select"] = [row(PDF)];
    rights.can_see_folder = false;
    expect(await viewUrl(FILE)).toEqual({ ok: false, error: "We couldn’t find that file." });
    expect(rpc).toHaveBeenCalledWith("portal", "can_see_folder", { folder: FOLDER });
    expect(ops("storage", "createSignedUrl")).toEqual([]);
  });

  it("finds nothing for a file RLS hides, or a malformed id", async () => {
    results["files.select"] = [{ data: null, error: null }];
    expect((await viewUrl(FILE)).ok).toBe(false);
    expect((await viewUrl("../etc")).ok).toBe(false);
    expect(ops("storage", "createSignedUrl")).toEqual([]);
  });

  it("refuses when signed out", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await viewUrl(FILE)).ok).toBe(false);
  });
});

describe("deleteFile", () => {
  const path = storagePathFor(FOLDER, "plan.pdf");
  const file = { data: { id: FILE, folder_id: FOLDER, storage_path: path, name: "plan.pdf" }, error: null };
  const folder = (ministry_id: string | null) => ({ data: { id: FOLDER, ministry_id }, error: null });

  it("deletes the audited row first, then the storage object", async () => {
    results["files.select"] = [file];
    results["folders.select"] = [folder(YOUTH)];
    results["files.delete"] = [{ data: [{ id: FILE }], error: null }];
    results["storage.remove"] = [{ data: [{ name: path }], error: null }];
    expect(await deleteFile(FILE)).toEqual({ ok: true, message: "Deleted plan.pdf." });
    const order = calls.filter((c) => (c.table === "files" && c.op === "delete") || (c.table === "storage" && c.op === "remove"));
    expect(order.map((c) => `${c.table}.${c.op}`)).toEqual(["files.delete", "storage.remove"]);
    expect(ops("storage", "remove")[0].args).toEqual([[path]]);
  });

  it("still reports success when the object removal fails after the row is gone, and logs the orphan", async () => {
    results["files.select"] = [file];
    results["folders.select"] = [folder(YOUTH)];
    results["files.delete"] = [{ data: [{ id: FILE }], error: null }];
    results["storage.remove"] = [{ data: null, error: { message: "boom" } }];
    expect((await deleteFile(FILE)).ok).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });

  it("in a church-wide folder only an admin deletes; leadership is refused before any delete", async () => {
    role = "leadership";
    results["files.select"] = [file];
    results["folders.select"] = [folder(null)];
    expect(await deleteFile(FILE)).toEqual({ ok: false, error: "Ask an admin to remove this file." });
    expect(ops("files", "delete")).toEqual([]);
    expect(ops("storage", "remove")).toEqual([]);
  });

  it("an admin deletes from a church-wide folder", async () => {
    role = "admin";
    results["files.select"] = [file];
    results["folders.select"] = [folder(null)];
    results["files.delete"] = [{ data: [{ id: FILE }], error: null }];
    results["storage.remove"] = [{ data: [{ name: path }], error: null }];
    expect((await deleteFile(FILE)).ok).toBe(true);
  });

  it("refuses a ministry member who isn't the lead, and never touches storage when RLS deletes nothing", async () => {
    results["files.select"] = [file, file];
    results["folders.select"] = [folder(YOUTH), folder(YOUTH)];
    rights.can_manage_folder = false;
    expect(await deleteFile(FILE)).toEqual({ ok: false, error: "Only the ministry lead or an admin can delete this file." });
    rights.can_manage_folder = true;
    results["files.delete"] = [{ data: [], error: null }];
    expect((await deleteFile(FILE)).ok).toBe(false);
    expect(ops("storage", "remove")).toEqual([]);
  });
});

describe("sensitive folders", () => {
  const SECRET = "Altar Call names.pdf";
  const path = storagePathFor(FOLDER, "names.pdf");
  const logs = () => rpc.mock.calls.filter((c) => c[1] === "log_sensitive_access").map((c) => c[2]);
  const order = () => calls.filter((c) => c.table === "rpc" || c.table === "storage" || c.op === "insert" || c.op === "delete").map((c) => `${c.table}.${c.op}`);

  beforeEach(() => {
    rights.folder_is_sensitive = true;
  });

  describe("downloadUrl / viewUrl", () => {
    const file = { data: { id: FILE, folder_id: FOLDER, storage_path: path, name: SECRET, mime: PDF }, error: null };

    const LOCKED = "This folder locked again. Enter your code to keep going.";
    const GENERIC = "Something went wrong. Please try again.";
    const adminSigns = () => ops("adminStorage", "createSignedUrl").map((c) => c.args);

    it("records the download, checks the ticket as the caller, then signs a 60-second link with the service role", async () => {
      results["files.select"] = [file];
      results["adminStorage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
      expect(await downloadUrl(FILE)).toEqual({ ok: true, url: "https://signed" });
      expect(logs()).toEqual([{ p_kind: "download", p_folder: FOLDER, p_file: FILE, p_path: null }]);
      expect(rpc).toHaveBeenCalledWith("portal", "has_file_ticket", { path });
      const o = calls.map((c) => `${c.table}.${c.op}`);
      expect(o.indexOf("rpc.log_sensitive_access")).toBeLessThan(o.indexOf("rpc.has_file_ticket"));
      expect(o.indexOf("rpc.has_file_ticket")).toBeLessThan(o.indexOf("adminStorage.createSignedUrl"));
      expect(adminSigns()).toEqual([[path, 60, { download: SECRET }]]);
      // Security review M2: the member's own client never signs a sensitive file.
      expect(ops("storage", "createSignedUrl")).toEqual([]);
    });

    it("records a view, then signs a 60-second link the browser can show", async () => {
      results["files.select"] = [file];
      results["adminStorage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
      expect(await viewUrl(FILE)).toEqual({ ok: true, url: "https://signed" });
      expect(logs()).toEqual([{ p_kind: "view", p_folder: FOLDER, p_file: FILE, p_path: null }]);
      expect(adminSigns()).toEqual([[path, 60, undefined]]);
      expect(ops("storage", "createSignedUrl")).toEqual([]);
    });

    it("never signs when the record fails, and says the folder locked again", async () => {
      rpcErrors.log_sensitive_access = { code: "42501", message: "this folder is locked" };
      results["files.select"] = [file, file];
      expect(await downloadUrl(FILE)).toEqual({ ok: false, error: LOCKED });
      expect(await viewUrl(FILE)).toEqual({ ok: false, error: LOCKED });
      expect(createAdmin).not.toHaveBeenCalled();
      expect(ops("storage", "createSignedUrl")).toEqual([]);
    });

    it("the record cap (54000) gets its own calm message, not \"locked again\", and never signs", async () => {
      rpcErrors.log_sensitive_access = { code: "54000", message: "too many" };
      results["files.select"] = [file, file];
      expect(await downloadUrl(FILE)).toEqual({ ok: false, error: RECORD_FULL });
      expect(await viewUrl(FILE)).toEqual({ ok: false, error: RECORD_FULL });
      expect(createAdmin).not.toHaveBeenCalled();
    });

    it("never signs without a live ticket (the unlock ended between the record and the check)", async () => {
      rights.has_file_ticket = false;
      results["files.select"] = [file, file];
      expect(await downloadUrl(FILE)).toEqual({ ok: false, error: LOCKED });
      expect(await viewUrl(FILE)).toEqual({ ok: false, error: LOCKED });
      expect(createAdmin).not.toHaveBeenCalled();
    });

    it("a ticket check error or a signing failure is the generic error and leaks nothing", async () => {
      rpcErrors.has_file_ticket = { code: "500", message: SECRET };
      results["files.select"] = [file];
      expect(await downloadUrl(FILE)).toEqual({ ok: false, error: GENERIC });
      expect(createAdmin).not.toHaveBeenCalled();
      delete rpcErrors.has_file_ticket;
      results["files.select"] = [file, file];
      results["adminStorage.createSignedUrl"] = [
        { data: null, error: { message: SECRET, status: 500 } },
        { data: null, error: { message: "Object not found", status: 400, code: "NoSuchKey" } },
      ];
      const out = [await downloadUrl(FILE), await viewUrl(FILE)];
      expect(out).toEqual([
        { ok: false, error: GENERIC },
        { ok: false, error: GENERIC },
      ]);
      expect(JSON.stringify(out)).not.toContain(SECRET);
    });

    it("a stale list after the folder re-locks gets the locked-again copy when the folder id is passed", async () => {
      const gone = { data: null, error: null };
      results["files.select"] = [gone, gone, gone];
      const LOCKED = "This folder locked again. Enter your code to keep going.";
      expect(await downloadUrl(FILE, FOLDER)).toEqual({ ok: false, error: LOCKED });
      expect(await viewUrl(FILE, FOLDER)).toEqual({ ok: false, error: LOCKED });
      expect(await deleteFile(FILE, FOLDER)).toEqual({ ok: false, error: LOCKED });
      expect(logs()).toEqual([]);
      expect(ops("storage", "createSignedUrl")).toEqual([]);
    });

    it("a file someone else deleted from a still-unlocked folder gets the not-found copy", async () => {
      const gone = { data: null, error: null };
      unlockEnd = "2026-12-16T20:42:00.000Z";
      results["files.select"] = [gone, gone, gone];
      const NOT_FOUND = "We couldn’t find that file.";
      expect(await downloadUrl(FILE, FOLDER)).toEqual({ ok: false, error: NOT_FOUND });
      expect(await viewUrl(FILE, FOLDER)).toEqual({ ok: false, error: NOT_FOUND });
      expect(await deleteFile(FILE, FOLDER)).toEqual({ ok: false, error: NOT_FOUND });
    });

    it("guard: never trusts the passed folder id: a normal or unseen folder stays not found", async () => {
      const gone = { data: null, error: null };
      const NOT_FOUND = "We couldn’t find that file.";
      rights.folder_is_sensitive = false;
      results["files.select"] = [gone];
      expect(await downloadUrl(FILE, FOLDER)).toEqual({ ok: false, error: NOT_FOUND });
      rights.folder_is_sensitive = true;
      rights.can_see_folder = false;
      results["files.select"] = [gone];
      expect(await viewUrl(FILE, FOLDER)).toEqual({ ok: false, error: NOT_FOUND });
      results["files.select"] = [gone];
      expect(await deleteFile(FILE, "not-a-uuid")).toEqual({ ok: false, error: NOT_FOUND });
    });

    it("a normal folder never records", async () => {
      rights.folder_is_sensitive = false;
      results["files.select"] = [file];
      results["storage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
      await downloadUrl(FILE);
      expect(logs()).toEqual([]);
      expect(createAdmin).not.toHaveBeenCalled();
    });
  });

  describe("uploads", () => {
    const input = { folderId: FOLDER, path, name: "names.pdf", size: 2048, mime: PDF };

    it("beginUpload refuses a post attachment for a sensitive folder", async () => {
      const out = await beginUpload({ folderId: FOLDER, name: "names.pdf", size: 10, mime: PDF, postId: POST });
      expect(out).toEqual({ ok: false, error: "Files in a locked folder can’t be attached to an update." });
      expect(storageCalls()).toEqual([]);
    });

    it("finishUpload records folder_open and the upload before checking the object and inserting", async () => {
      results["storage.info"] = [{ data: { size: 2048, contentType: PDF }, error: null }];
      results["files.insert"] = [{ data: { id: FILE }, error: null }];
      expect((await finishUpload(input)).ok).toBe(true);
      expect(logs()).toEqual([
        { p_kind: "folder_open", p_folder: FOLDER, p_file: null, p_path: null },
        { p_kind: "upload", p_folder: FOLDER, p_file: null, p_path: path },
      ]);
      const o = order();
      expect(o.lastIndexOf("rpc.log_sensitive_access")).toBeLessThan(o.indexOf("storage.info"));
      expect(o.indexOf("storage.info")).toBeLessThan(o.indexOf("files.insert"));
    });

    it("upload, abandon and delete show the record cap message on 54000", async () => {
      rpcErrors.log_sensitive_access = { code: "54000" };
      expect(await finishUpload(input)).toEqual({ ok: false, error: RECORD_FULL });
      expect(await abandonUpload({ folderId: FOLDER, path, name: "names.pdf" })).toEqual({ ok: false, error: RECORD_FULL });
      results["files.select"] = [{ data: { id: FILE, folder_id: FOLDER, storage_path: path, name: "names.pdf" }, error: null }];
      results["folders.select"] = [{ data: { id: FOLDER, ministry_id: YOUTH, sensitive: true }, error: null }];
      expect(await deleteFile(FILE)).toEqual({ ok: false, error: RECORD_FULL });
      expect(ops("files", "delete")).toEqual([]);
    });

    it("finishUpload stops when the record fails", async () => {
      rpcErrors.log_sensitive_access = { code: "42501" };
      const out = await finishUpload(input);
      expect(out.ok).toBe(false);
      expect(ops("storage", "info")).toEqual([]);
      expect(ops("files", "insert")).toEqual([]);
    });

    it("abandonUpload records the upload before removing, and stops when the record fails", async () => {
      results["files.select"] = [{ data: null, error: null }];
      results["storage.info"] = [{ data: { createdAt: new Date().toISOString() }, error: null }];
      results["storage.remove"] = [{ data: [{ name: path }], error: null }];
      expect(await abandonUpload({ folderId: FOLDER, path, name: "names.pdf" })).toEqual({ ok: true });
      expect(logs()).toEqual([{ p_kind: "upload", p_folder: FOLDER, p_file: null, p_path: path }]);
      expect(order().indexOf("rpc.log_sensitive_access")).toBeLessThan(order().indexOf("storage.remove"));

      calls = [];
      rpcErrors.log_sensitive_access = { code: "42501" };
      expect((await abandonUpload({ folderId: FOLDER, path, name: "names.pdf" })).ok).toBe(false);
      expect(ops("storage", "remove")).toEqual([]);
    });
  });

  describe("deleteFile", () => {
    const file = { data: { id: FILE, folder_id: FOLDER, storage_path: path, name: SECRET }, error: null };
    const folder = { data: { id: FOLDER, ministry_id: YOUTH, sensitive: true }, error: null };

    it("records the delete before the row delete, then removes the object too", async () => {
      results["files.select"] = [file];
      results["folders.select"] = [folder];
      results["files.delete"] = [{ data: [{ id: FILE }], error: null }];
      results["storage.remove"] = [{ data: [{ name: path }], error: null }];
      expect((await deleteFile(FILE)).ok).toBe(true);
      expect(logs()).toEqual([{ p_kind: "delete", p_folder: FOLDER, p_file: FILE, p_path: null }]);
      const o = order();
      expect(o.indexOf("rpc.log_sensitive_access")).toBeLessThan(o.indexOf("files.delete"));
      expect(o.indexOf("files.delete")).toBeLessThan(o.indexOf("storage.remove"));
    });

    it("deletes nothing when the record fails", async () => {
      rpcErrors.log_sensitive_access = { code: "42501" };
      results["files.select"] = [file];
      results["folders.select"] = [folder];
      expect((await deleteFile(FILE)).ok).toBe(false);
      expect(ops("files", "delete")).toEqual([]);
      expect(ops("storage", "remove")).toEqual([]);
    });
  });

  it("guard: no failure path logs a folder or file name", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    rpcErrors.log_sensitive_access = { code: "42501", message: SECRET };
    results["files.select"] = [
      { data: { id: FILE, folder_id: FOLDER, storage_path: path, name: SECRET, mime: PDF }, error: null },
      { data: { id: FILE, folder_id: FOLDER, storage_path: path, name: SECRET, mime: PDF }, error: null },
      { data: { id: FILE, folder_id: FOLDER, storage_path: path, name: SECRET }, error: null },
    ];
    results["folders.select"] = [{ data: { id: FOLDER, ministry_id: YOUTH, sensitive: true }, error: null }];
    await downloadUrl(FILE);
    await viewUrl(FILE);
    await deleteFile(FILE);
    await finishUpload({ folderId: FOLDER, path, name: "names.pdf", size: 2048, mime: PDF });
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/Altar Call|names\.pdf/);
  });
});
