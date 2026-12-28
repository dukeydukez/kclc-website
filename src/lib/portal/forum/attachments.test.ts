import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Result = { data?: unknown; error: { code?: string; message?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result[]> = {};
let uploadAllowed = true;
const OPS = ["select", "insert", "eq", "is", "maybeSingle", "single"];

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
  chain.then = (resolve: (r: Result) => void) => resolve(results[key]?.shift() ?? { data: null, error: null });
  return chain;
}

const storageOp =
  (op: string) =>
  async (...args: unknown[]) => {
    calls.push({ table: "storage", op, args });
    return results[`storage.${op}`]?.shift() ?? { data: null, error: { message: "unqueued" } };
  };

const rpc = vi.fn(async (fn: string) => {
  if (fn === "my_access") return { data: [{ status: "approved", church_role: "staff" }], error: null };
  if (fn === "record_upload") return { data: uploadAllowed, error: null };
  return { data: null, error: { message: "unknown" } };
});
const createClient = vi.fn(async () => ({
  auth: { getUser: async () => ({ data: { user: { id: UID } }, error: null }) },
  from: (table: string) => builder(table),
  schema: () => ({ rpc }),
  storage: {
    from: (bucket: string) => {
      calls.push({ table: "storage", op: "from", args: [bucket] });
      return {
        createSignedUploadUrl: storageOp("createSignedUploadUrl"),
        createSignedUrl: storageOp("createSignedUrl"),
        info: storageOp("info"),
        remove: storageOp("remove"),
      };
    },
  },
}));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: () => createClient() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { abandonForumAttachment, beginForumAttachment, finishForumAttachment, forumAttachmentUrl } = await import("./attachments");
const { forumPathFor } = await import("./paths");

const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const THREAD = "33333333-3333-4333-8333-333333333333";
const REPLY = "44444444-4444-4444-8444-444444444444";
const FILE = "55555555-5555-4555-8555-555555555555";
const ELSEWHERE = "99999999-9999-4999-8999-999999999999";
const PDF = "application/pdf";
const MB = 1024 * 1024;

const ops = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);
const post = (author = UID, removed_at: string | null = null) => ({ data: { id: THREAD, author_id: author, removed_at }, error: null });

beforeEach(() => {
  calls = [];
  results = {};
  uploadAllowed = true;
  rpc.mockClear();
  createClient.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("beginForumAttachment", () => {
  it("beginForumAttachment rejects logo.svg and a 60 MB pdf before any Supabase call", async () => {
    const svg = await beginForumAttachment({ threadId: THREAD, name: "logo.svg", size: 10, mime: "image/svg+xml" });
    const big = await beginForumAttachment({ threadId: THREAD, name: "report.pdf", size: 60 * MB, mime: PDF });
    expect(svg.ok).toBe(false);
    expect(big).toEqual({ ok: false, error: "This file is over 50 MB. Upload a smaller copy." });
    expect(createClient).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it("counts against the upload limit, then signs a forum path for the caller's own thread", async () => {
    results["forum_threads.select"] = [post()];
    results["storage.createSignedUploadUrl"] = [{ data: { token: "tok" }, error: null }];
    const out = await beginForumAttachment({ threadId: THREAD, name: "Plan (v2).pdf", size: 10, mime: PDF });
    expect(out).toMatchObject({ ok: true, token: "tok" });
    expect(out.ok && out.path).toMatch(new RegExp(`^forum/${THREAD}/[0-9a-f-]{36}-Plan-v2\\.pdf$`));
    expect(rpc).toHaveBeenCalledWith("record_upload");
    expect(ops("storage", "from")[0].args).toEqual(["portal-files"]);
  });

  it("checks a reply under its own thread", async () => {
    results["forum_replies.select"] = [post()];
    results["storage.createSignedUploadUrl"] = [{ data: { token: "tok" }, error: null }];
    expect((await beginForumAttachment({ threadId: THREAD, replyId: REPLY, name: "a.pdf", size: 10, mime: PDF })).ok).toBe(true);
    expect(ops("forum_replies", "eq").map((c) => c.args)).toEqual([
      ["id", REPLY],
      ["thread_id", THREAD],
    ]);
  });

  it("refuses someone else's post, a removed post and a missing post without counting or signing", async () => {
    results["forum_threads.select"] = [post(OTHER), post(UID, "2026-12-12T00:00:00Z"), { data: null, error: null }];
    const input = { threadId: THREAD, name: "a.pdf", size: 10, mime: PDF };
    expect(await beginForumAttachment(input)).toEqual({ ok: false, error: "You can only attach files to your own posts." });
    expect(await beginForumAttachment(input)).toEqual({ ok: false, error: "This post has been removed." });
    expect(await beginForumAttachment(input)).toEqual({ ok: false, error: "We couldn’t find that post." });
    expect(rpc).not.toHaveBeenCalledWith("record_upload");
    expect(ops("storage", "createSignedUploadUrl")).toEqual([]);
  });

  it("stops at the hourly upload limit", async () => {
    uploadAllowed = false;
    results["forum_threads.select"] = [post()];
    expect(await beginForumAttachment({ threadId: THREAD, name: "a.pdf", size: 10, mime: PDF })).toEqual({
      ok: false,
      error: "You’ve uploaded a lot in the last hour. Try again a little later.",
    });
    expect(ops("storage", "createSignedUploadUrl")).toEqual([]);
  });
});

describe("finishForumAttachment", () => {
  const path = forumPathFor(THREAD, "a.pdf");
  const input = { threadId: THREAD, name: "a.pdf", size: 10, mime: PDF, path };

  it("refuses a path from another thread before any call", async () => {
    expect(await finishForumAttachment({ ...input, path: forumPathFor(ELSEWHERE, "a.pdf") })).toEqual({
      ok: false,
      error: "That upload doesn’t match this post. Please try again.",
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("records the attachment with the stored size", async () => {
    results["storage.info"] = [{ data: { size: 9, contentType: PDF }, error: null }];
    results["forum_attachments.insert"] = [{ data: { id: FILE }, error: null }];
    expect(await finishForumAttachment({ ...input, replyId: REPLY })).toEqual({ ok: true, id: FILE, message: "Attached a.pdf." });
    expect(ops("forum_attachments", "insert")[0].args[0]).toEqual({
      thread_id: THREAD,
      reply_id: REPLY,
      storage_path: path,
      name: "a.pdf",
      size_bytes: 9,
      mime: PDF,
      uploaded_by: UID,
    });
  });

  it("removes the orphan and maps the cap when the insert is refused", async () => {
    results["storage.info"] = [{ data: { size: 9, contentType: PDF }, error: null }];
    results["forum_attachments.insert"] = [{ data: null, error: { code: "23514", message: "a post can have at most 5 attachments" } }];
    results["storage.remove"] = [{ data: [{ name: path }], error: null }];
    expect(await finishForumAttachment(input)).toEqual({ ok: false, error: "A post can have up to 5 files." });
    expect(ops("storage", "remove")[0].args).toEqual([[path]]);
  });
});

describe("abandonForumAttachment", () => {
  const path = forumPathFor(THREAD, "a.pdf");

  it("removes a fresh object with no attachment row", async () => {
    results["forum_attachments.select"] = [{ data: null, error: null }];
    results["storage.info"] = [{ data: { createdAt: new Date().toISOString() }, error: null }];
    results["storage.remove"] = [{ data: [{ name: path }], error: null }];
    expect(await abandonForumAttachment({ threadId: THREAD, path, name: "a.pdf" })).toEqual({ ok: true });
  });

  it("never removes an object an attachment row points at, or a path from another thread", async () => {
    results["forum_attachments.select"] = [{ data: { id: FILE }, error: null }];
    expect((await abandonForumAttachment({ threadId: THREAD, path, name: "a.pdf" })).ok).toBe(false);
    expect((await abandonForumAttachment({ threadId: ELSEWHERE, path, name: "a.pdf" })).ok).toBe(false);
    expect(ops("storage", "remove")).toEqual([]);
  });
});

describe("forumAttachmentUrl", () => {
  it("signs a 60-second download named after the file", async () => {
    const path = forumPathFor(THREAD, "a.pdf");
    results["forum_attachments.select"] = [{ data: { id: FILE, storage_path: path, name: "Plan (v2).pdf" }, error: null }];
    results["storage.createSignedUrl"] = [{ data: { signedUrl: "https://signed" }, error: null }];
    expect(await forumAttachmentUrl(FILE)).toEqual({ ok: true, url: "https://signed" });
    expect(ops("storage", "createSignedUrl")[0].args).toEqual([path, 60, { download: "Plan (v2).pdf" }]);
  });

  it("finds nothing for a row RLS hides or a malformed id", async () => {
    results["forum_attachments.select"] = [{ data: null, error: null }];
    expect(await forumAttachmentUrl(FILE)).toEqual({ ok: false, error: "We couldn’t find that file." });
    expect((await forumAttachmentUrl("../x")).ok).toBe(false);
    expect(ops("storage", "createSignedUrl")).toEqual([]);
  });
});
