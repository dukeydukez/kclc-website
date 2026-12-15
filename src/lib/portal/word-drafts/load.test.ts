import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; count?: number | null; error: { code?: string } | null };
type Call = { op: string; args: unknown[] };

let calls: Call[] = [];
let result: Result = { data: null, error: null };
let caller: { admin: boolean; aal2: boolean } | null = null;

function builder() {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "order", "limit", "maybeSingle"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ op, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(result);
  return chain;
}

const from = vi.fn(() => builder());
vi.mock("../forum/session", () => ({
  forumCaller: async () => (caller ? { ...caller, uid: "u", leadership: true, superAdmin: false, supabase: { from } } : null),
}));

const { loadWordDraft, waitingWordDrafts } = await import("./load");

const ID = "55555555-5555-4555-8555-555555555555";
const THREAD = "66666666-6666-4666-8666-666666666666";
const row = {
  id: ID,
  service_date: "2026-12-13",
  title: "Walking in the light",
  body: "Pastor opened with **John 8:12**.",
  flags: ["Check the spelling of Brenae."],
  video_url: "https://www.youtube.com/watch?v=abc",
  preacher: "Pastor Patrick",
  status: "draft",
  thread_id: null,
};

beforeEach(() => {
  calls = [];
  result = { data: row, error: null };
  caller = { admin: true, aal2: true };
  from.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("loadWordDraft", () => {
  it("shapes the draft for an admin at aal2", async () => {
    expect(await loadWordDraft(ID)).toEqual({
      id: ID,
      serviceDate: "December 13, 2026",
      preacher: "Pastor Patrick",
      videoUrl: "https://www.youtube.com/watch?v=abc",
      title: "Walking in the light",
      body: "Pastor opened with **John 8:12**.",
      flags: ["Check the spelling of Brenae."],
      status: "draft",
      threadId: null,
    });
    expect(from).toHaveBeenCalledWith("word_drafts");
    expect(calls).toContainEqual({ op: "eq", args: ["id", ID] });
  });

  it.each([
    ["staff", { admin: false, aal2: false }],
    ["an admin at aal1", { admin: true, aal2: false }],
    ["a signed-out caller", null],
  ])("returns null for %s without reading", async (_who, who) => {
    caller = who;
    expect(await loadWordDraft(ID)).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("returns null for a bad id, a missing row or a read error", async () => {
    expect(await loadWordDraft("nope")).toBeNull();
    result = { data: null, error: null };
    expect(await loadWordDraft(ID)).toBeNull();
    result = { data: null, error: { code: "XX000" } };
    expect(await loadWordDraft(ID)).toBeNull();
  });

  it("keeps a posted draft's thread and drops bad flags and non-https video links", async () => {
    result = { data: { ...row, status: "posted", thread_id: THREAD, flags: "oops", video_url: "javascript:alert(1)" }, error: null };
    expect(await loadWordDraft(ID)).toMatchObject({ status: "posted", threadId: THREAD, flags: [], videoUrl: null });
  });
});

describe("waitingWordDrafts", () => {
  it("counts waiting drafts and names the newest for an admin at aal2", async () => {
    result = { data: [{ id: ID }], count: 2, error: null };
    expect(await waitingWordDrafts()).toEqual({ count: 2, latestId: ID });
    expect(calls).toContainEqual({ op: "eq", args: ["status", "draft"] });
    expect(calls).toContainEqual({ op: "order", args: ["service_date", { ascending: false }] });
  });

  it("is zero for staff and for an admin at aal1, without reading", async () => {
    caller = { admin: false, aal2: false };
    expect(await waitingWordDrafts()).toEqual({ count: 0, latestId: null });
    caller = { admin: true, aal2: false };
    expect(await waitingWordDrafts()).toEqual({ count: 0, latestId: null });
    expect(from).not.toHaveBeenCalled();
  });

  it("is zero when the read fails", async () => {
    result = { data: null, count: null, error: { code: "XX000" } };
    expect(await waitingWordDrafts()).toEqual({ count: 0, latestId: null });
  });
});
