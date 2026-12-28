import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

const rpc = vi.fn<(fn: string, args: unknown) => Promise<{ data: unknown; error: { code?: string } | null }>>();
const schema = vi.fn((_name: string) => ({ rpc }));
const from = vi.fn();
let user: { id: string } | null = { id: "u1" };

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    schema,
    from,
  }),
}));
// normalizeQuery lives in the forum loader, which pulls in unrelated server code.
vi.mock("../forum/load", () => ({
  normalizeQuery: (raw: string) => {
    const q = raw.trim();
    return q.length >= 2 && q.length <= 100 ? q : null;
  },
}));

const { searchPortal, groupRows } = await import("./load");
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

const row = (section: "updates" | "calendar" | "forum", id: string, over = {}) => ({
  section, id, title: `T ${id}`, at: "2026-12-10T15:00:00Z", rank: 0.5, ...over,
});

beforeEach(() => {
  rpc.mockReset();
  schema.mockClear();
  from.mockClear();
  errorSpy.mockClear();
  user = { id: "u1" };
});

describe("searchPortal", () => {
  it("passes the query only as the rpc argument", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const nasty = `  a,b).or(id.eq.1)  `;
    await searchPortal(nasty);
    expect(schema).toHaveBeenCalledWith("portal");
    expect(rpc).toHaveBeenCalledWith("search_portal", { p_q: nasty.trim(), p_per_section: 10 });
    expect(from).not.toHaveBeenCalled();
  });

  it.each(["", " ", "a", " a ", "x".repeat(101)])("%j is too_short and calls nothing", async (q) => {
    expect(await searchPortal(q)).toEqual({ kind: "too_short" });
    expect(rpc).not.toHaveBeenCalled();
    expect(schema).not.toHaveBeenCalled();
  });

  it("is signed_out without a user", async () => {
    user = null;
    expect(await searchPortal("choir")).toEqual({ kind: "signed_out" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("an rpc error is logged and returns error", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await searchPortal("choir")).toEqual({ kind: "error" });
    expect(errorSpy).toHaveBeenCalledWith("[portal] portal search failed", "42501");
  });

  it("a thrown failure is logged and returns error", async () => {
    rpc.mockRejectedValue(new Error("boom"));
    expect(await searchPortal("choir")).toEqual({ kind: "error" });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("groups hits by section with the same links the card uses", async () => {
    rpc.mockResolvedValue({
      data: [row("updates", "p1"), row("calendar", "e1"), row("forum", "t1")],
      error: null,
    });
    const res = await searchPortal("choir");
    if (res.kind !== "ok") throw new Error("expected ok");
    expect(res.groups.updates.hits[0].href).toBe("/portal/updates#post-p1");
    expect(res.groups.calendar.hits[0].href).toBe("/portal/calendar/e1");
    expect(res.groups.forum.hits[0].href).toBe("/portal/forum/t1");
    expect(res.groups.forum.hits[0].at).toEqual(new Date("2026-12-10T15:00:00Z"));
  });
});

describe("groupRows", () => {
  it("shows 10 and flags more when an 11th row came back", () => {
    const rows = Array.from({ length: 11 }, (_, i) => row("forum", `t${i}`, { rank: 1 - i / 100 }));
    const g = groupRows(rows);
    expect(g.forum.hits).toHaveLength(10);
    expect(g.forum.more).toBe(true);
    expect(g.updates).toEqual({ hits: [], more: false });
  });

  it("orders by rank, then newest", () => {
    const g = groupRows([
      row("updates", "old", { rank: 0.5, at: "2026-12-01T00:00:00Z" }),
      row("updates", "new", { rank: 0.5, at: "2026-12-09T00:00:00Z" }),
      row("updates", "best", { rank: 0.9, at: "2026-11-01T00:00:00Z" }),
    ]);
    expect(g.updates.hits.map((h) => h.id)).toEqual(["best", "new", "old"]);
  });
});
