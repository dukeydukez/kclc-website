import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result> = {};
let user: { id: string } | null = { id: "u1" };

// Records every query-builder method called, whatever its name, so a filter
// added to newItems (lt, in, not, ...) shows up in the guard below.
function builder(table: string): unknown {
  const chain: unknown = new Proxy(
    {},
    {
      get: (_target, op) => {
        if (op === "then") {
          return (resolve: (r: Result) => void) => resolve(results[table] ?? { data: [], error: null });
        }
        return (...args: unknown[]) => {
          calls.push({ table, op: String(op), args });
          return chain;
        };
      },
    },
  );
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (table: string) => builder(table),
    schema: () => ({ rpc: badgeRpc }),
  }),
}));
const badgeRpc = vi.fn(async (_fn: string): Promise<{ data: unknown; error: unknown }> => ({ data: 7, error: null }));

const { loadNewEvents, loadUnread, loadWhatsNew } = await import("./load");
const { NO_UNREAD } = await import("./sections");
const { CHANGES } = await import("../changes/entries");

const NOW = new Date("2027-01-04T15:00:00Z");
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
const on = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);

beforeEach(() => {
  calls = [];
  results = {};
  user = { id: "u1" };
  errorSpy.mockClear();
});
afterEach(() => vi.clearAllMocks());

describe("loadUnread", () => {
  it("skips your own items but keeps rows with no author", async () => {
    await loadUnread(NOW);
    expect(on("posts", "or").map((c) => c.args)).toContainEqual(["author_id.is.null,author_id.neq.u1"]);
    expect(on("forum_threads", "or").map((c) => c.args)).toContainEqual(["author_id.is.null,author_id.neq.u1"]);
    expect(on("events", "or").map((c) => c.args)).toContainEqual(["created_by.is.null,created_by.neq.u1"]);
    expect(on("posts", "neq")).toHaveLength(0);
    expect(on("forum_threads", "neq")).toHaveLength(0);
  });

  it("counts a row with a NULL author as unread", async () => {
    results = { forum_threads: { data: [{ id: "t-null", author_id: null }], error: null } };
    expect((await loadUnread(NOW)).forum).toBe(true);
  });

  it("skips removed threads", async () => {
    await loadUnread(NOW);
    expect(on("forum_threads", "is").map((c) => c.args)).toContainEqual(["removed_at", null]);
  });

  it("skips declined events", async () => {
    await loadUnread(NOW);
    expect(on("events", "neq").map((c) => c.args)).toContainEqual(["status", "declined"]);
  });

  it("flags a section when a row exists", async () => {
    results = { posts: { data: [{ id: "p1" }], error: null } };
    expect(await loadUnread(NOW)).toEqual({ updates: true, calendar: false, forum: false, changes: false });
  });

  it("treats only the failing section as read, and logs", async () => {
    results = {
      events: { data: null, error: { code: "42501" } },
      forum_threads: { data: [{ id: "t1" }], error: null },
    };
    expect(await loadUnread(NOW)).toEqual({ updates: false, calendar: false, forum: true, changes: false });
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("whats new"), "42501");
  });

  it("returns NO_UNREAD and logs when the visits read errors", async () => {
    results = { section_visits: { data: null, error: { code: "42501" } } };
    expect(await loadUnread(NOW)).toEqual(NO_UNREAD);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("flags changes when the page was never visited", async () => {
    expect((await loadUnread(new Date("2026-12-15T15:00:00Z"))).changes).toBe(true);
  });

  it("clears changes once the page was seen after the newest entry", async () => {
    const seen = new Date(new Date(CHANGES[0].at).getTime() + 60_000).toISOString();
    results = { section_visits: { data: [{ section: "changes", seen_at: seen }], error: null } };
    expect((await loadUnread(new Date("2026-12-15T15:00:00Z"))).changes).toBe(false);
  });

  // portal.badge_counts and the parity test in src/test/pg/push-core.test.ts
  // copy these filters. If newItems gains, loses or changes one, this fails, so
  // the SQL copy gets updated with it.
  it("guard: newItems applies exactly the filters badge_counts mirrors", async () => {
    await loadUnread(NOW);
    const filters = (table: string) =>
      calls.filter((c) => c.table === table && !["select", "order", "limit"].includes(c.op)).map((c) => [c.op, c.args[0], c.args[1]]);
    const since = expect.any(String);
    expect(filters("posts")).toEqual([
      ["gt", "created_at", since],
      ["or", "author_id.is.null,author_id.neq.u1", undefined],
    ]);
    expect(filters("events")).toEqual([
      ["gt", "created_at", since],
      ["or", "created_by.is.null,created_by.neq.u1", undefined],
      ["neq", "status", "declined"],
    ]);
    expect(filters("forum_threads")).toEqual([
      ["gt", "created_at", since],
      ["or", "author_id.is.null,author_id.neq.u1", undefined],
      ["is", "removed_at", null],
    ]);
  });

  it("returns NO_UNREAD when signed out", async () => {
    user = null;
    expect(await loadUnread(NOW)).toEqual(NO_UNREAD);
    expect(calls).toHaveLength(0);
  });
});

describe("loadWhatsNew", () => {
  it("reads one more than the limit with an exact count, newest first", async () => {
    await loadWhatsNew(NOW);
    const selects = on("posts", "select");
    expect(selects[0].args[1]).toEqual({ count: "exact", head: false });
    expect(on("posts", "limit")[0].args).toEqual([9]);
    expect(on("posts", "order")[0].args).toEqual(["created_at", { ascending: false }]);
    expect(on("events", "select")[0].args[0]).toContain("title");
  });

  it("applies the own-item, removed and declined filters", async () => {
    await loadWhatsNew(NOW);
    expect(on("posts", "or").map((c) => c.args)).toContainEqual(["author_id.is.null,author_id.neq.u1"]);
    expect(on("events", "or").map((c) => c.args)).toContainEqual(["created_by.is.null,created_by.neq.u1"]);
    expect(on("events", "neq").map((c) => c.args)).toContainEqual(["status", "declined"]);
    expect(on("forum_threads", "is").map((c) => c.args)).toContainEqual(["removed_at", null]);
  });

  it("merges the sections with links, and keeps the other two when one errors", async () => {
    results = {
      posts: { data: [{ id: "p1", title: "Post", created_at: "2027-01-04T14:00:00Z" }], error: null },
      events: { data: null, error: { code: "42501" } },
      forum_threads: { data: [{ id: "t1", title: "Thread", created_at: "2027-01-04T14:30:00Z" }], error: null },
    };
    const out = await loadWhatsNew(NOW);
    expect(out.items.map((i) => [i.section, i.href])).toEqual([
      ["forum", "/portal/forum/t1"],
      ["updates", "/portal/updates#post-p1"],
    ]);
    expect(out.more).toBe(0);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("counts rows beyond the limit", async () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({
      id: `p${i}`, title: "x", created_at: new Date(NOW.getTime() - i * 1000).toISOString(),
    }));
    results = { posts: { data: rows, error: null } };
    const out = await loadWhatsNew(NOW);
    expect(out.items).toHaveLength(8);
    expect(out.more).toBe(1);
    expect(out.moreBySection).toEqual({ updates: 1, calendar: 0, forum: 0 });
  });

  it("splits the overflow by section, adding what a section's own query left out", async () => {
    const rows = (n: number, base: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `r${base}-${i}`, title: "x", created_at: new Date(NOW.getTime() - (base + i) * 1000).toISOString() }));
    results = { posts: { data: rows(5, 0), error: null }, events: { data: rows(4, 100), error: null }, forum_threads: { data: rows(3, 200), error: null } };
    const out = await loadWhatsNew(NOW);
    expect(out.more).toBe(4);
    expect(out.moreBySection).toEqual({ updates: 0, calendar: 1, forum: 3 });
  });

  it("reports the latest unseen change, or null once seen", async () => {
    const later = new Date("2026-12-15T15:00:00Z");
    expect((await loadWhatsNew(later)).latestChange).toEqual({ title: CHANGES[0].title });
    const seen = new Date(new Date(CHANGES[0].at).getTime() + 60_000).toISOString();
    results = { section_visits: { data: [{ section: "changes", seen_at: seen }], error: null } };
    expect((await loadWhatsNew(later)).latestChange).toBeNull();
  });

  it("returns empty and logs when the visits read errors", async () => {
    results = { section_visits: { data: null, error: { code: "42501" } } };
    expect(await loadWhatsNew(NOW)).toEqual({ items: [], more: 0, moreBySection: { updates: 0, calendar: 0, forum: 0 }, latestChange: null });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("returns empty when signed out", async () => {
    user = null;
    expect(await loadWhatsNew(NOW)).toEqual({ items: [], more: 0, moreBySection: { updates: 0, calendar: 0, forum: 0 }, latestChange: null });
  });
});

describe("loadNewEvents", () => {
  it("uses the What's New calendar filters and reads event dates, newest first", async () => {
    await loadNewEvents(NOW);
    expect(on("events", "or").map((c) => c.args)).toContainEqual(["created_by.is.null,created_by.neq.u1"]);
    expect(on("events", "neq").map((c) => c.args)).toContainEqual(["status", "declined"]);
    expect(on("events", "select")[0].args[0]).toContain("starts_at");
    expect(on("events", "order")[0].args).toEqual(["created_at", { ascending: false }]);
    expect(on("events", "limit")[0].args).toEqual([6]);
    expect(on("posts", "select")).toHaveLength(0);
  });

  it("returns up to five events with links and counts the rest", async () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({
      id: `e${i}`, title: `Event ${i}`, created_at: new Date(NOW.getTime() - i * 1000).toISOString(),
      starts_at: "2027-02-07T15:00:00Z", all_day: false,
    }));
    results = { events: { data: rows, error: null, count: 9 } as Result };
    const out = await loadNewEvents(NOW);
    expect(out.items).toHaveLength(5);
    expect(out.items[0]).toMatchObject({ id: "e0", title: "Event 0", href: "/portal/calendar/e0", allDay: false });
    expect(out.items[0].startsAt.toISOString()).toBe("2027-02-07T15:00:00.000Z");
    expect(out.more).toBe(4);
  });

  it("returns nothing and logs when the read errors", async () => {
    results = { events: { data: null, error: { code: "42501" } } };
    expect(await loadNewEvents(NOW)).toEqual({ items: [], more: 0 });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("returns nothing when signed out", async () => {
    user = null;
    expect(await loadNewEvents(NOW)).toEqual({ items: [], more: 0 });
  });
});

describe("loadBadgeCount", () => {
  it("returns my_badge_count, or null on any failure", async () => {
    const { loadBadgeCount } = await import("./load");
    expect(await loadBadgeCount()).toBe(7);
    expect(badgeRpc).toHaveBeenCalledWith("my_badge_count");
    badgeRpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    expect(await loadBadgeCount()).toBeNull();
    badgeRpc.mockRejectedValueOnce(new Error("x"));
    expect(await loadBadgeCount()).toBeNull();
  });
});
