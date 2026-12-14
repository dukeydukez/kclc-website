import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const resendConstructed = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    constructor() {
      resendConstructed();
    }
  },
}));

type Filter = [string, ...unknown[]];
type Query = { table: string; columns: string; options: unknown; filters: Filter[] };
const queries: Query[] = [];
const rpcs: { schema: string; fn: string; args: unknown }[] = [];
let results: Record<string, { data: unknown; error: unknown; count?: number | null }> = {};

function from(table: string) {
  const q: Query = { table, columns: "", options: undefined, filters: [] };
  queries.push(q);
  const record =
    (op: string) =>
    (...args: unknown[]) => {
      q.filters.push([op, ...args]);
      return chain;
    };
  const chain: Record<string, unknown> = {
    select(columns: string, options?: unknown) {
      q.columns = columns;
      q.options = options;
      return chain;
    },
    eq: record("eq"),
    neq: record("neq"),
    is: record("is"),
    not: record("not"),
    in: record("in"),
    lt: record("lt"),
    gte: record("gte"),
    or: record("or"),
    order: record("order"),
    limit: record("limit"),
    maybeSingle: () => Promise.resolve(results[`${table}:single`] ?? { data: null, error: null }),
    then: (resolve: (v: unknown) => unknown) => {
      const key = q.options ? `${table}:count` : table;
      return resolve(results[key] ?? { data: [], error: null });
    },
  };
  return chain;
}

function client() {
  return {
    from,
    schema(schema: string) {
      return {
        from,
        rpc: async (fn: string, args: unknown) => {
          rpcs.push({ schema, fn, args });
          return results[`rpc:${fn}`] ?? { data: null, error: null };
        },
      };
    },
  };
}
const createPortalAdminClient = vi.fn(client);
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const { liveDigestDeps, liveScheduleDeps } = await import("./live");

const week = { weekStart: "2027-03-15", from: new Date("2027-03-15T04:00:00Z"), to: new Date("2027-03-22T04:00:00Z") };
const has = (q: Query | undefined, ...f: Filter) => expect(q?.filters).toContainEqual(f);

describe("liveDigestDeps", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "portal@send.kclcministries.org");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
    vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
    queries.length = 0;
    rpcs.length = 0;
    results = {};
    createPortalAdminClient.mockClear();
    resendConstructed.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    expect(resendConstructed).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is enabled only when PORTAL_DIGEST_ENABLED is exactly true", () => {
    expect(liveDigestDeps().enabled()).toBe(false);
    vi.stubEnv("PORTAL_DIGEST_ENABLED", "TRUE");
    expect(liveDigestDeps().enabled()).toBe(false);
    vi.stubEnv("PORTAL_DIGEST_ENABLED", "true");
    expect(liveDigestDeps().enabled()).toBe(true);
  });

  it("takes the site URL from the portal environment", () => {
    expect(liveDigestDeps().siteUrl).toBe("https://kclcministries.org");
  });

  it("reads only confirmed events, threads that aren't removed, and updates since the Monday before", async () => {
    results = {
      events: {
        data: [
          {
            id: "e1",
            title: "Youth Night",
            starts_at: "2027-03-19T23:00:00Z",
            ends_at: "2027-03-20T01:00:00Z",
            all_day: false,
            recurrence: "none",
            recurrence_until: null,
            status: "confirmed",
            visibility: "staff",
            ministry_id: "m1",
            priority: "growth",
          },
        ],
        error: null,
      },
      ministries: { data: [{ id: "m1", name: "Youth" }], error: null },
      key_dates: { data: [{ date: "2027-03-21", label: "Palm Sunday", is_blackout: false }], error: null },
      posts: { data: [{ id: "p1", title: "Note", ministry_id: null, created_at: "2027-03-14T12:00:00Z" }], error: null },
      forum_threads: { data: [{ id: "t1", title: "Topic", category: "general", created_at: "2027-03-14T12:00:00Z" }], error: null },
      "events:count": { data: null, error: null, count: 4 },
    };
    const data = await liveDigestDeps().loadData(week);

    const events = queries.find((q) => q.table === "events" && !q.options);
    has(events, "eq", "status", "confirmed");
    has(events, "lt", "starts_at", "2027-03-22T04:00:00.000Z");
    expect(events?.columns).not.toContain("*");

    const threads = queries.find((q) => q.table === "forum_threads");
    has(threads, "is", "removed_at", null);
    has(threads, "gte", "created_at", "2027-03-08T05:00:00.000Z");
    expect(threads?.columns).toBe("id, title, category, created_at");

    const posts = queries.find((q) => q.table === "posts");
    has(posts, "gte", "created_at", "2027-03-08T05:00:00.000Z");

    const keyDates = queries.find((q) => q.table === "key_dates");
    has(keyDates, "gte", "date", "2027-03-15");
    has(keyDates, "lt", "date", "2027-03-22");

    const pending = queries.find((q) => q.table === "events" && q.options);
    has(pending, "eq", "status", "proposed");
    expect(pending?.options).toMatchObject({ count: "exact", head: true });

    expect(data).toMatchObject({ weekStart: "2027-03-15", pendingApprovals: 4 });
    expect(data.events).toEqual([expect.objectContaining({ eventId: "e1", title: "Youth Night", ministryName: "Youth", status: "confirmed", priority: "Manifest Growth" })]);
    expect(events?.columns).toContain("priority");
    expect(data.keyDates).toEqual([{ date: "2027-03-21", label: "Palm Sunday", isBlackout: false }]);
    expect(data.updates).toEqual([{ id: "p1", title: "Note", ministryName: null, createdAt: new Date("2027-03-14T12:00:00Z") }]);
    expect(data.threads).toEqual([{ id: "t1", title: "Topic", category: "general", createdAt: new Date("2027-03-14T12:00:00Z") }]);
  });

  it("throws when any read fails, so the run reports failed", async () => {
    results = { forum_threads: { data: null, error: { code: "42501" } } };
    await expect(liveDigestDeps().loadData(week)).rejects.toThrow();
  });

  it("recipients are approved, email_confirmed and email_digest = true, with leadership for admin and leadership", async () => {
    results = {
      profiles: {
        data: [
          { email: "a@example.com", full_name: "A", church_role: "admin" },
          { email: "b@example.com", full_name: "B", church_role: "leadership" },
          { email: "c@example.com", full_name: "C", church_role: "staff" },
          { email: "C@example.com ", full_name: "C again", church_role: "staff" },
          { email: "d@example.com", full_name: "D", church_role: "member" },
          { email: " ", full_name: "Blank", church_role: "staff" },
        ],
        error: null,
      },
    };
    const people = await liveDigestDeps().recipients();
    const q = queries.find((x) => x.table === "profiles");
    has(q, "eq", "status", "approved");
    has(q, "eq", "email_confirmed", true);
    has(q, "eq", "email_digest", true);
    expect(q?.columns).toBe("email, full_name, church_role");
    expect(people).toEqual([
      { email: "a@example.com", name: "A", leadership: true },
      { email: "b@example.com", name: "B", leadership: true },
      { email: "c@example.com", name: "C", leadership: false },
      { email: "d@example.com", name: "D", leadership: false },
    ]);
  });

  it("claims and finishes through the portal-schema functions", async () => {
    results = { "rpc:claim_digest_week": { data: true, error: null } };
    const d = liveDigestDeps();
    expect(await d.claim("2027-03-15")).toBe(true);
    await d.finish("2027-03-15", { sent: 2, failed: 1, skipped: 3 });
    expect(rpcs).toEqual([
      { schema: "portal", fn: "claim_digest_week", args: { p_week: "2027-03-15" } },
      { schema: "portal", fn: "finish_digest_week", args: { p_week: "2027-03-15", p_sent: 2, p_failed: 1, p_skipped: 3 } },
    ]);
  });

  it("a claim error throws rather than reading as a claim", async () => {
    results = { "rpc:claim_digest_week": { data: null, error: { code: "PGRST" } } };
    await expect(liveDigestDeps().claim("2027-03-15")).rejects.toThrow();
  });

  it("passes test mode and the alert address through from the environment", () => {
    expect(liveDigestDeps().onlyTo).toBeNull();
    expect(liveScheduleDeps().alertTo).toBeNull();
    vi.stubEnv("PORTAL_DIGEST_ONLY_TO", "dwayne@example.org");
    vi.stubEnv("PORTAL_DIGEST_ALERT_EMAIL", "alerts@example.org");
    expect(liveDigestDeps().onlyTo).toBe("dwayne@example.org");
    expect(liveScheduleDeps().alertTo).toBe("alerts@example.org");
  });

  it("weekRun reads this week's ledger row, null when the week was never claimed", async () => {
    expect(await liveScheduleDeps().weekRun("2027-03-15")).toBeNull();
    const q = queries.find((x) => x.table === "digest_runs");
    has(q, "eq", "week_start", "2027-03-15");

    results = { "digest_runs:single": { data: { finished_at: null, sent: 0, failed: 0, skipped: 0 }, error: null } };
    expect(await liveScheduleDeps().weekRun("2027-03-15")).toEqual({ finished: false, finishedAt: null, sent: 0, failed: 0, skipped: 0 });

    results = { "digest_runs:single": { data: null, error: { code: "PGRST" } } };
    await expect(liveScheduleDeps().weekRun("2027-03-15")).rejects.toThrow();
  });
});
