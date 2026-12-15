import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result> = {};
let clientThrows = false;
let user: { id: string } | null = { id: "u1" };

// Chainable stand-in. A chain resolves with results["<table>:<tag>"], where the
// tag tells the two posts reads apart ("church" or "ministry").
function builder(table: string) {
  let tag = "";
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "neq", "lt", "gte", "or", "is", "not", "order", "limit", "maybeSingle"]) {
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

let admin = false;
vi.mock("@/lib/portal/admin/guard", () => ({
  requireAdmin: async () => (admin ? { supabase: {}, uid: "u1" } : null),
}));
vi.mock("@/lib/portal/avatars/sign", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  signAvatarUrls: async (_db: unknown, paths: (string | null)[]) =>
    new Map(paths.filter(Boolean).map((p) => [p as string, `https://signed.test/${p}`])),
}));

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => {
    if (clientThrows) throw new Error("PortalEnvError");
    return {
      auth: { getUser: async () => ({ data: { user }, error: null }) },
      from: (table: string) => builder(table),
    };
  },
}));

const { loadHome } = await import("./load");

const NOW = new Date("2027-01-04T15:00:00Z");
const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  calls = [];
  results = {};
  clientThrows = false;
  user = { id: "u1" };
  admin = false;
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

  it("logs under the neutral portal prefix, not the admin one", async () => {
    results = { "posts:ministry": { data: null, error: { code: "42501" } } };
    await loadHome(NOW);
    const first = String(errorSpy.mock.calls[0]?.[0]);
    expect(first.startsWith("[portal] ")).toBe(true);
    expect(first).not.toContain("[portal admin]");
  });

  it("reads event series in start order, so a cap cuts the latest ones", async () => {
    await loadHome(NOW);
    const order = calls.find((c) => c.table === "events" && c.op === "order");
    expect(order?.args[0]).toBe("starts_at");
  });

  it("warns when the event series read hits its cap", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    results = { events: { data: Array.from({ length: 500 }, () => null).map((_, i) => ({ id: `e${i}` })), error: null } };
    await loadHome(NOW).catch(() => undefined);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[portal\] .*500/));
    warn.mockRestore();
  });

  it("stays quiet under the cap", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await loadHome(NOW);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("adds the planning form quick link from PORTAL_PLANNING_FORM_URL only when it is a valid https URL", async () => {
    vi.stubEnv("PORTAL_PLANNING_FORM_URL", "https://forms.example/plan");
    const set = await loadHome(NOW);
    expect(set.kind === "ok" && set.data.quickLinks.find((l) => l.label === "2027 planning form")?.href).toBe("https://forms.example/plan");
    vi.stubEnv("PORTAL_PLANNING_FORM_URL", "");
    const unset = await loadHome(NOW);
    expect(unset.kind === "ok" && unset.data.quickLinks.map((l) => l.label)).not.toContain("2027 planning form");
    vi.unstubAllEnvs();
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
      args: [
        "and(recurrence.neq.none,or(recurrence_until.is.null,recurrence_until.gte.2026-12-04)),ends_at.gt.2027-01-04T15:00:00.000Z",
      ],
    });
  });

  it("reads key dates, with their blackout flag, from today in Toronto", async () => {
    await loadHome(new Date("2027-01-05T03:00:00Z")); // still January 4 in Toronto
    expect(calls).toContainEqual({ table: "key_dates", op: "gte", args: ["date", "2027-01-04"] });
    const select = calls.find((c) => c.table === "key_dates" && c.op === "select");
    expect(String(select?.args[0])).toContain("is_blackout");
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

  it("reads the event's Manifest priority", async () => {
    await loadHome(NOW);
    const select = calls.find((c) => c.table === "events" && c.op === "select");
    expect(String(select?.args[0])).toContain("priority");
  });

  it("greets by the person's first name from their own profile", async () => {
    results = { profiles: { data: { full_name: "Keisha Campbell-Richards" }, error: null } };
    const out = await loadHome(NOW);
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", "u1"] });
    expect(out.kind === "ok" && out.data.greeting).toBe("Good morning, Keisha");
  });

  it("drops the name, without failing the page, when the profile read errors", async () => {
    results = { profiles: { data: null, error: { code: "42501" } } };
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.data.greeting).toBe("Good morning");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("greets without a name when there's no user", async () => {
    user = null;
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.data.greeting).toBe("Good morning");
    expect(calls.some((c) => c.table === "profiles")).toBe(false);
  });
});

describe("loadHome people for Online now", () => {
  const rows = {
    profiles: {
      data: [
        { id: "u2", full_name: "Samuel Osei", status: "approved", avatar_path: "u2/a.webp" },
        { id: "u3", full_name: "Grace Adeyemi", status: "approved", avatar_path: null },
      ],
      error: null,
    },
  };

  it("is an empty list for a viewer who can't administer, and doesn't read profiles", async () => {
    results = rows;
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.data.people).toEqual([]);
    expect(calls.filter((c) => c.table === "profiles" && c.op === "eq" && c.args[0] === "status")).toEqual([]);
  });

  it("lists approved people with a signed picture link for an admin", async () => {
    admin = true;
    results = rows;
    const out = await loadHome(NOW);
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["status", "approved"] });
    expect(out.kind === "ok" && out.data.people).toEqual([
      { id: "u2", name: "Samuel Osei", avatarSrc: "https://signed.test/u2/a.webp" },
      { id: "u3", name: "Grace Adeyemi", avatarSrc: null },
    ]);
  });

  it("falls back to no people, not an error, when the admin read fails", async () => {
    admin = true;
    results = { profiles: { data: null, error: { code: "42501" } } };
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.data.people).toEqual([]);
  });
});
