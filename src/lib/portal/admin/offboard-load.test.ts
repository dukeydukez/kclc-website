import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
const createSignedUrls = vi.fn(async (paths: string[], _seconds: number) => ({
  data: paths.map((path) => ({ path, signedUrl: `https://x.test/${path}`, error: null })),
  error: null,
}));

// In-memory stand-in for the query builder: eq (including detail->>key), in,
// order and limit filter rows; or() is ignored (the event filter is checked on staging).
function builder(table: string) {
  let rows = [...(tables[table] ?? [])];
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.or = () => chain;
  chain.eq = (column: string, value: unknown) => {
    const [col, key] = column.split("->>");
    rows = rows.filter((r) => (key ? String((r[col] as Row)?.[key]) === value : r[col] === value));
    return chain;
  };
  chain.in = (column: string, values: unknown[]) => {
    rows = rows.filter((r) => values.includes(r[column]));
    return chain;
  };
  chain.order = (column: string, opts?: { ascending?: boolean }) => {
    const dir = opts?.ascending === false ? -1 : 1;
    rows = [...rows].sort((a, b) => String(a[column]).localeCompare(String(b[column])) * dir);
    return chain;
  };
  chain.limit = (n: number) => {
    rows = rows.slice(0, n);
    return chain;
  };
  chain.maybeSingle = () => Promise.resolve({ data: rows[0] ?? null, error: null });
  chain.then = (resolve: (r: unknown) => void) => resolve({ data: rows, error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }) },
    from: (t: string) => builder(t),
    schema: () => ({ rpc: async () => ({ data: true, error: null }) }),
    storage: { from: () => ({ createSignedUrls }) },
  }),
}));

const { loadOffboard } = await import("./offboard-load");

const ME = "11111111-1111-4111-8111-111111111111";
const ODETTE = "33333333-3333-4333-8333-333333333333";
const YOUTH = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EASTER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const firstRun = {
  successor: null,
  memberships_removed: [{ ministry_id: YOUTH, role: "lead" }],
  ministries_without_lead: [YOUTH],
  events_reassigned: [],
  events_unowned: [EASTER],
  already_suspended: false,
};
const secondRun = {
  ...firstRun,
  memberships_removed: [],
  ministries_without_lead: [],
  events_unowned: [],
  already_suspended: true,
};
const audit = (action: string, detail: Row, at: string): Row => ({ action, target_id: ODETTE, detail, created_at: at });

beforeEach(() => {
  tables = {
    profiles: [
      { id: ODETTE, full_name: "Odette Fraser", status: "suspended", avatar_path: `${ODETTE}/a.webp` },
      { id: ME, full_name: "Admin Person", status: "approved", avatar_path: null },
    ],
    ministry_members: [],
    ministries: [{ id: YOUTH, name: "Youth" }],
    events: [{ id: EASTER, title: "Easter rehearsal", starts_at: "2027-03-25T23:00:00Z", owner_id: null }],
    audit_log: [],
  };
});

async function checklist() {
  const load = await loadOffboard(ODETTE);
  if (load.kind !== "ok") throw new Error(`load ${load.kind}`);
  return load.data.checklist;
}

describe("loadOffboard checklist", () => {
  it("offboard, ban fails, retry: the reopened checklist still lists the ministry without a lead and the unowned event", async () => {
    tables.audit_log = [
      audit("profile.offboard", firstRun, "2027-01-04T15:00:00.000Z"),
      audit("auth.ban", { ok: false }, "2027-01-04T15:00:01.000Z"),
      audit("auth.ban", { ok: true }, "2027-01-04T15:05:00.000Z"),
    ];
    const c = await checklist();
    expect(c?.summary.ministriesWithoutLead).toEqual([YOUTH]);
    expect(c?.summary.eventsUnowned).toEqual([EASTER]);
    expect(c?.names.events[EASTER]).toBe("Easter rehearsal");
    expect(c?.banned).toBe(true);
  });

  it("keeps the first run's lists when Offboard was run again on a suspended person", async () => {
    tables.audit_log = [
      audit("profile.offboard", firstRun, "2027-01-04T15:00:00.000Z"),
      audit("auth.ban", { ok: false }, "2027-01-04T15:00:01.000Z"),
      audit("profile.offboard", secondRun, "2027-01-04T15:05:00.000Z"),
      audit("auth.ban", { ok: true }, "2027-01-04T15:05:01.000Z"),
    ];
    const c = await checklist();
    expect(c?.summary.alreadySuspended).toBe(false);
    expect(c?.summary.ministriesWithoutLead).toEqual([YOUTH]);
    expect(c?.at).toBe("2027-01-04T15:00:00.000Z");
    expect(c?.banned).toBe(true);
  });

  it("falls back to the latest row when every run found them already suspended", async () => {
    tables.audit_log = [
      audit("profile.offboard", { ...secondRun, events_unowned: [EASTER] }, "2027-01-04T15:00:00.000Z"),
      audit("auth.ban", { ok: true }, "2027-01-04T15:00:01.000Z"),
    ];
    const c = await checklist();
    expect(c?.summary.alreadySuspended).toBe(true);
    expect(c?.summary.eventsUnowned).toEqual([EASTER]);
  });

  it("reports an unknown ban outcome as null when no auth.ban row follows the offboard", async () => {
    tables.audit_log = [
      audit("auth.ban", { ok: true }, "2027-01-01T15:00:00.000Z"),
      audit("profile.offboard", firstRun, "2027-01-04T15:00:00.000Z"),
    ];
    expect((await checklist())?.banned).toBeNull();
  });
});

describe("loadOffboard header picture", () => {
  it("signs an approved person's picture for the header", async () => {
    tables.profiles = tables.profiles.map((p) => (p.id === ODETTE ? { ...p, status: "approved" } : p));
    const load = await loadOffboard(ODETTE);
    expect(load.kind === "ok" && load.data.person?.avatarUrl).toBe(`https://x.test/${ODETTE}/a.webp`);
  });

  it("never serves a suspended person's picture", async () => {
    createSignedUrls.mockClear();
    const load = await loadOffboard(ODETTE);
    expect(load.kind === "ok" && load.data.person).toMatchObject({ status: "suspended", avatarUrl: null });
    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});
