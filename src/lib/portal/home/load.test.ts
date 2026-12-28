import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Result = { data?: unknown; error: { code?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result> = {};
let clientThrows = false;
let user: { id: string } | null = { id: "u1" };

// Chainable stand-in. A chain resolves with results["<table>:<tag>"], where the
// tag tells the two posts reads apart ("church" or "ministry"), and the
// birthday read ("profiles:birthdays") from the other profiles reads.
function builder(table: string) {
  let tag = "";
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "in", "neq", "lt", "gte", "or", "is", "not", "order", "limit", "maybeSingle"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      if (table === "posts" && op === "is") tag = "church";
      if (table === "posts" && op === "not") tag = "ministry";
      if (table === "profiles" && op === "not") tag = "birthdays";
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

  it("never adds a planning form quick link", async () => {
    const out = await loadHome(NOW, true);
    expect(out.kind === "ok" && out.data.quickLinks.map((l) => l.label)).not.toContain("2027 planning form");
  });

  describe("the 2027 plan card", () => {
    const writer = () => {
      results = {
        ministry_members: { data: [{ ministry_id: "m1" }], error: null },
        ministries: { data: [{ id: "m1", name: "Youth" }], error: null },
        ministry_plans: { data: [{ ministry_id: "m1", status: "initial", review_state: "with_reviewers" }], error: null },
        plan_dates: { data: [{ initial_due: "2027-01-11", revised_due: null, board_signoff: null }], error: null },
      };
    };

    it("shows a writer the next plan date and their plan's label once plans are open to staff", async () => {
      writer();
      const out = await loadHome(NOW, true);
      expect(out.kind === "ok" && out.data.plan).toEqual({
        dateLine: "Initial plans due January 11, 2027",
        plans: [{ ministryId: "m1", name: "Youth", label: "Initial plan with reviewers", href: "/portal/plans/m1" }],
      });
    });

    it("is hidden, with no plan reads, while plans aren't open to staff", async () => {
      writer();
      const out = await loadHome(NOW, false);
      expect(out.kind === "ok" && out.data.plan).toBeNull();
      expect(calls.some((c) => c.table === "ministry_members" || c.table === "plan_dates")).toBe(false);
    });

    it("is hidden for staff in no planning ministry", async () => {
      results = { ministry_members: { data: [], error: null } };
      const out = await loadHome(NOW, true);
      expect(out.kind === "ok" && out.data.plan).toBeNull();
    });

    it("is cosmetic: a failed plan read hides the card and logs, and Home still loads", async () => {
      writer();
      results.ministry_plans = { data: null, error: { code: "42501" } };
      const out = await loadHome(NOW, true);
      expect(out.kind).toBe("ok");
      expect(out.kind === "ok" && out.data.plan).toBeNull();
      expect(errorSpy).toHaveBeenCalledWith("[portal] home plans read failed", "42501");
    });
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
    results = { profiles: { data: { full_name: "Keisha Campbell-Richards", preferred_name: null }, error: null } };
    const out = await loadHome(NOW);
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", "u1"] });
    expect(out.kind === "ok" && out.data.greeting).toBe("Good morning, Keisha");
  });

  it("greets by the whole preferred name, read with the full name", async () => {
    results = { profiles: { data: { full_name: "Monique Brown", preferred_name: "Sis. Monique" }, error: null } };
    const out = await loadHome(NOW);
    const select = calls.find((c) => c.table === "profiles" && c.op === "select" && String(c.args[0]).startsWith("full_name"));
    expect(select?.args[0]).toBe("full_name, preferred_name");
    expect(out.kind === "ok" && out.data.greeting).toBe("Good morning, Sis. Monique");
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
    // No own-name read; the birthday read (RLS-scoped) is separate.
    expect(calls.some((c) => c.table === "profiles" && c.op === "eq" && c.args[0] === "id")).toBe(false);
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
    // The birthday read also filters on status; the Online now read is the one that selects avatar_path.
    expect(calls.filter((c) => c.table === "profiles" && c.op === "select" && String(c.args[0]).includes("avatar_path"))).toEqual([]);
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

describe("loadHome birthday shout-out", () => {
  type Row = { id: string; full_name: string; preferred_name: string | null; birthday_month: number; birthday_day: number; status: string };
  const row = (id: string, month: number, day: number, status = "approved", preferred: string | null = null): Row => ({
    id,
    full_name: `Person ${id}`,
    preferred_name: preferred,
    birthday_month: month,
    birthday_day: day,
    status,
  });
  const withRows = (rows: Row[]) => {
    results = { "profiles:birthdays": { data: rows, error: null } };
  };

  it("reads approved people with a shared birthday, never the year", async () => {
    await loadHome(NOW);
    const bdays = calls.filter((c) => c.table === "profiles" && c.op === "select" && String(c.args[0]).includes("birthday_month"));
    expect(bdays).toHaveLength(1);
    expect(String(bdays[0].args[0])).not.toContain("birth_year");
    expect(calls).toContainEqual({ table: "profiles", op: "not", args: ["birthday_month", "is", null] });
  });

  it("on February 28, 2027 lists a February 29 person and never a suspended February 28 row", async () => {
    withRows([row("leap", 2, 29), row("sus", 2, 28, "suspended")]);
    const out = await loadHome(new Date("2027-02-28T15:00:00Z"));
    expect(out.kind === "ok" && out.data.birthdays.map((b) => b.id)).toEqual(["leap"]);
  });

  it("at 11:30 p.m. Toronto on March 3 (04:30 UTC March 4) doesn't list a March 4 person yet", async () => {
    withRows([row("m4", 3, 4)]);
    const out = await loadHome(new Date("2027-03-04T04:30:00Z"));
    expect(out.kind === "ok" && out.data.birthdays).toEqual([]);
  });

  it("never lists a declined or pending person", async () => {
    withRows([row("dec", 1, 4, "declined"), row("pen", 1, 4, "pending"), row("ok", 1, 4)]);
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.data.birthdays.map((b) => b.id)).toEqual(["ok"]);
  });

  it("marks the viewer's own birthday and uses their preferred name", async () => {
    withRows([row("u1", 1, 4, "approved", "Sis. Monique"), row("u2", 1, 4)]);
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.data.birthdays).toEqual([
      { id: "u2", name: "Person", isViewer: false },
      { id: "u1", name: "Sis. Monique", isViewer: true },
    ]);
  });

  it("is cosmetic: a failed birthday read still renders Home, without the card, and logs", async () => {
    results = { "profiles:birthdays": { data: null, error: { code: "42501" } } };
    const out = await loadHome(NOW);
    expect(out.kind).toBe("ok");
    expect(out.kind === "ok" && out.data.birthdays).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[portal] birthday read failed", "42501");
  });
});

describe("loadHome alerts config", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("passes the switch with the VAPID public key, so the card's tap can subscribe", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "BPublicKey");
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.push).toEqual({ enabled: true, vapidKey: "BPublicKey" });
  });

  it("is off, with no key, when the switch is off", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "BPublicKey");
    const out = await loadHome(NOW);
    expect(out.kind === "ok" && out.push).toEqual({ enabled: false, vapidKey: null });
  });
});
