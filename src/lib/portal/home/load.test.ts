import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result> = {};
let clientThrows = false;

// Chainable stand-in. A chain resolves with results["<table>:<tag>"], where the
// tag tells the two posts reads apart ("church" or "ministry").
function builder(table: string) {
  let tag = "";
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "neq", "lt", "gte", "or", "is", "not", "order", "limit"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      if (table === "posts" && op === "is") tag = "church";
      if (table === "posts" && op === "not") tag = "ministry";
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) =>
    resolve(results[tag ? `${table}:${tag}` : table] ?? { data: [], error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => {
    if (clientThrows) throw new Error("PortalEnvError");
    return { from: (table: string) => builder(table) };
  },
}));

const { loadHome } = await import("./load");

const NOW = new Date("2027-01-04T15:00:00Z");
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  calls = [];
  results = {};
  clientThrows = false;
  errorSpy.mockClear();
});
afterEach(() => vi.clearAllMocks());

describe("loadHome", () => {
  it("returns empty sections, not an error, when RLS returns nothing", async () => {
    const out = await loadHome(NOW);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data).toMatchObject({ events: [], churchPosts: [], ministryPosts: [], keyDates: [] });
    expect(out.data.quickLinks.map((l) => l.label)).toEqual(["Announcement request", "Email signature"]);
    expect(out.data.theme).toEqual({ month: "January", theme: "Consecration" });
  });

  it("treats a null data payload as empty", async () => {
    results = { events: { data: null, error: null }, folders: { data: null, error: null } };
    expect((await loadHome(NOW)).kind).toBe("ok");
  });

  it("fails closed and logs when any read errors", async () => {
    results = { "posts:ministry": { data: null, error: { code: "42501" } } };
    expect(await loadHome(NOW)).toEqual({ kind: "error" });
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("home"), "42501");
  });

  it("fails closed when the client can't be built", async () => {
    clientThrows = true;
    expect(await loadHome(NOW)).toEqual({ kind: "error" });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("looks up the Brand & Media folder by name, never by a fixed id", async () => {
    results = { folders: { data: [{ id: "f-brand" }], error: null } };
    const out = await loadHome(NOW);
    expect(calls).toContainEqual({ table: "folders", op: "eq", args: ["name", "Brand & Media"] });
    expect(out.kind === "ok" && out.data.quickLinks.at(-1)?.href).toBe("/portal/files/f-brand");
  });

  it("reads only non-declined events that could touch the next seven days", async () => {
    await loadHome(NOW);
    const ev = calls.filter((c) => c.table === "events");
    expect(ev).toContainEqual({ table: "events", op: "neq", args: ["status", "declined"] });
    expect(ev).toContainEqual({ table: "events", op: "lt", args: ["starts_at", "2027-01-11T15:00:00.000Z"] });
    expect(ev).toContainEqual({
      table: "events",
      op: "or",
      args: ["recurrence.neq.none,ends_at.gt.2027-01-04T15:00:00.000Z"],
    });
  });

  it("reads key dates from today in Toronto", async () => {
    await loadHome(new Date("2027-01-05T03:00:00Z")); // still January 4 in Toronto
    expect(calls).toContainEqual({ table: "key_dates", op: "gte", args: ["date", "2027-01-04"] });
  });

  it("splits church-wide and ministry posts and shapes them", async () => {
    results = {
      "posts:church": {
        data: [{ id: "c1", title: "Watch Night", body: "Join us", ministry_id: null, created_at: "2027-01-01T05:00:00Z" }],
        error: null,
      },
      "posts:ministry": {
        data: [{ id: "m1", title: "Youth night", body: "Pizza", ministry_id: "y", created_at: "2027-01-02T15:00:00Z" }],
        error: null,
      },
      ministries: { data: [{ id: "y", name: "Youth" }], error: null },
    };
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.data.churchPosts[0]).toMatchObject({ id: "c1", ministry: "Church-wide" });
    expect(out.kind === "ok" && out.data.ministryPosts[0]).toMatchObject({ id: "m1", ministry: "Youth" });
  });
});
