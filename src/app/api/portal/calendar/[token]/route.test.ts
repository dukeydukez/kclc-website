import { writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let eqCalls: { table: string; column: string; value: unknown }[] = [];
let notCalls: { table: string; column: string; op: string; value: unknown }[] = [];
let selects: { table: string; columns: string }[] = [];
let limits: { table: string; n: number }[] = [];
// Simulates the migration not being applied: selecting this column errors with 42703.
let missingColumn: string | null = null;
let factors: { data: { factors: { factor_type: string; status: string }[] } | null; error: { message: string } | null } = { data: { factors: [] }, error: null };
const listFactors = vi.fn(async (_params: { userId: string }) => factors);

// A tiny in-memory stand-in for the service-role client: eq filters rows,
// everything else passes through.
function builder(table: string) {
  let rows = [...(tables[table] ?? [])];
  const chain: Record<string, unknown> = {};
  let selected = "";
  for (const op of ["neq", "lt", "or", "order"]) chain[op] = () => chain;
  chain.limit = (n: number) => {
    limits.push({ table, n });
    return chain;
  };
  chain.select = (columns: string) => {
    selects.push({ table, columns });
    selected = columns;
    return chain;
  };
  chain.not = (column: string, op: string, value: unknown) => {
    notCalls.push({ table, column, op, value });
    if (op === "is" && value === null) rows = rows.filter((r) => r[column] !== null && r[column] !== undefined);
    return chain;
  };
  chain.eq = (column: string, value: unknown) => {
    eqCalls.push({ table, column, value });
    rows = rows.filter((r) => r[column] === value);
    return chain;
  };
  chain.maybeSingle = () =>
    Promise.resolve(
      missingColumn && selected.includes(missingColumn)
        ? { data: null, error: { code: "42703", message: `column ${missingColumn} does not exist` } }
        : { data: rows[0] ?? null, error: null },
    );
  chain.then = (resolve: (r: unknown) => void) => resolve({ data: rows, error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/admin", () => ({
  // Mirrors the real client: no service key, no client.
  createPortalAdminClient: () => {
    if (!process.env.SUPABASE_SECRET_KEY) throw new Error("SUPABASE_SECRET_KEY is not set.");
    return { from: (t: string) => builder(t), auth: { admin: { mfa: { listFactors } } } };
  },
}));

const { GET } = await import("./route");
const { FEED_BIRTHDAY_COLUMNS } = await import("@/lib/portal/calendar/feed");
const { BIRTHDAY_COLUMNS, BIRTHDAY_LIMIT } = await import("@/lib/portal/birthdays/people");
const { resetPortalNoticesForTests } = await import("@/lib/portal/log");

const TOKEN = "q7Vb1XyZ0aB_c-DeFgHiJkLmNoPqRsTuVwXyZ012345";
const call = (segment: string) => GET(new Request(`http://localhost/api/portal/calendar/${segment}`), { params: Promise.resolve({ token: segment }) });

const event = (over: Row): Row => ({
  id: "0b6e3f0e-1a2b-4c3d-8e4f-5a6b7c8d9e0f",
  title: "Sunday prayer",
  notes: null,
  starts_at: "2027-03-14T23:00:00Z",
  ends_at: "2027-03-15T00:30:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: null,
  location_id: "main",
  support_teams: [],
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-03-01T12:00:00Z"), toFake: ["Date"] });
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
  eqCalls = [];
  notCalls = [];
  selects = [];
  limits = [];
  missingColumn = null;
  resetPortalNoticesForTests();
  factors = { data: { factors: [] }, error: null };
  listFactors.mockClear();
  tables = {
    calendar_feeds: [{ token: TOKEN, profile_id: "p1", ministry_ids: null, include_birthdays: false }],
    profiles: [{ id: "p1", status: "approved", church_role: "staff", mfa_required_from: null }],
    locations: [{ id: "main", name: "Main church area" }],
    events: [
      event({ notes: "Bring your Bible, a notebook; and a friend. We pray for the city, the church and every family on the list this month." }),
      event({ id: "e2", title: "Youth games night", status: "proposed", ministry_id: "youth", starts_at: "2027-03-20T23:00:00Z", ends_at: "2027-03-21T01:30:00Z" }),
      event({ id: "e3", title: "Board preparation", visibility: "leadership", starts_at: "2027-03-16T23:00:00Z", ends_at: "2027-03-17T00:00:00Z" }),
      event({ id: "e4", title: "All-staff meeting", all_day: true, starts_at: "2027-04-25T04:00:00Z", ends_at: "2027-04-26T04:00:00Z" }),
    ],
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("GET /api/portal/calendar/[token]", () => {
  it("serves a staff feed with the RFC 5545 headers the brief asks for", async () => {
    const res = await call(`${TOKEN}.ics`);
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=900");
    expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(body).toContain("DTSTART;TZID=America/Toronto:20270314T190000");
    expect(body).toContain("SUMMARY:(Proposed) Youth games night");
    expect(body).not.toContain("Board preparation");
    expect(eqCalls).toContainEqual({ table: "calendar_feeds", column: "token", value: TOKEN });
    if (process.env.ICS_SAMPLE_OUT) writeFileSync(process.env.ICS_SAMPLE_OUT, body);
  });

  it("an unknown token is a 404", async () => {
    const res = await call(`${"Z".repeat(43)}.ics`);
    expect(res.status).toBe(404);
  });

  it("a suspended owner is a 404 even with a valid token", async () => {
    tables.profiles = [{ id: "p1", status: "suspended", church_role: "admin" }];
    expect((await call(TOKEN)).status).toBe(404);
  });

  it("an offboarded staff owner's token is a 404 (suspended, feed row still there)", async () => {
    tables.profiles = [{ id: "p1", status: "suspended", church_role: "staff", mfa_required_from: null }];
    const res = await call(`${TOKEN}.ics`);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("BEGIN:VCALENDAR");
  });

  it("an owner promoted to leadership sees leadership events on the next fetch", async () => {
    tables.profiles = [{ id: "p1", status: "approved", church_role: "leadership" }];
    expect(await (await call(TOKEN)).text()).toContain("Board preparation");
  });

  describe("two-step sign-in for leadership owners", () => {
    beforeEach(() => {
      tables.profiles = [{ id: "p1", status: "approved", church_role: "leadership", mfa_required_from: "2027-01-15" }];
    });

    it("past the date with only an unverified factor: 404", async () => {
      factors = { data: { factors: [{ factor_type: "totp", status: "unverified" }] }, error: null };
      expect((await call(TOKEN)).status).toBe(404);
      expect(listFactors).toHaveBeenCalledWith({ userId: "p1" });
    });

    it("past the date with a verified TOTP factor: served", async () => {
      factors = { data: { factors: [{ factor_type: "totp", status: "verified" }] }, error: null };
      expect((await call(TOKEN)).status).toBe(200);
    });

    it("a verified phone factor doesn't count: 404", async () => {
      factors = { data: { factors: [{ factor_type: "phone", status: "verified" }] }, error: null };
      expect((await call(TOKEN)).status).toBe(404);
    });

    it("before the date: served without asking Auth", async () => {
      tables.profiles = [{ id: "p1", status: "approved", church_role: "leadership", mfa_required_from: "2027-06-01" }];
      expect((await call(TOKEN)).status).toBe(200);
      expect(listFactors).not.toHaveBeenCalled();
    });

    it("a factor lookup error fails closed: 503, no-store", async () => {
      factors = { data: null, error: { message: "auth down" } };
      vi.spyOn(console, "error").mockImplementation(() => {});
      const res = await call(TOKEN);
      expect(res.status).toBe(503);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    });
  });

  it("without the service key it answers 503, not a crash", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(TOKEN)).status).toBe(503);
  });
});

describe("GET /api/portal/calendar/[token] birthdays", () => {
  const person = (over: Row): Row => ({
    id: "p2",
    status: "approved",
    church_role: "staff",
    mfa_required_from: null,
    full_name: "Monique Barrett",
    preferred_name: "Sis. Monique",
    birthday_month: 3,
    birthday_day: 14,
    birth_year: 1961,
    ...over,
  });

  beforeEach(() => {
    tables.profiles = [
      { id: "p1", status: "approved", church_role: "staff", mfa_required_from: null, full_name: "Feed Owner", preferred_name: null, birthday_month: null, birthday_day: null },
      person({}),
      person({ id: "p3", full_name: "Suspended Person", preferred_name: null, status: "suspended", birthday_month: 4, birthday_day: 2, birth_year: 1979 }),
    ];
  });

  it("FEED_BIRTHDAY_COLUMNS is the staff birthday column list, never the year", () => {
    expect(FEED_BIRTHDAY_COLUMNS).toBe(BIRTHDAY_COLUMNS);
    expect(FEED_BIRTHDAY_COLUMNS).not.toMatch(/birth_year|details_answered_at/);
  });

  it("guard: switched off (the default): no birthdays and no birthday read", async () => {
    const body = await (await call(TOKEN)).text();
    expect(body).not.toContain("Birthday");
    expect(selects.some((s) => s.table === "profiles" && s.columns === FEED_BIRTHDAY_COLUMNS)).toBe(false);
  });

  it("switched on: approved people only, read with named columns and the explicit filters", async () => {
    tables.calendar_feeds = [{ token: TOKEN, profile_id: "p1", ministry_ids: null, include_birthdays: true }];
    const res = await call(TOKEN);
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).toContain("DTSTART;VALUE=DATE:20270314\r\nDTEND;VALUE=DATE:20270315\r\nSUMMARY:Happy Birthday\\, Sis. Monique");
    expect(body).not.toContain("Suspended Person");
    expect(body).not.toContain("1961");
    expect(selects).toContainEqual({ table: "profiles", columns: FEED_BIRTHDAY_COLUMNS });
    expect(eqCalls).toContainEqual({ table: "profiles", column: "status", value: "approved" });
    expect(notCalls).toContainEqual({ table: "profiles", column: "birthday_month", op: "is", value: null });
  });

  it("caps the birthday read at the Directory's limit", async () => {
    tables.calendar_feeds = [{ token: TOKEN, profile_id: "p1", ministry_ids: null, include_birthdays: true }];
    expect((await call(TOKEN)).status).toBe(200);
    expect(BIRTHDAY_LIMIT).toBe(1000);
    expect(limits).toContainEqual({ table: "profiles", n: BIRTHDAY_LIMIT });
  });

  it("before the migration (42703 on include_birthdays): events, no birthdays, one notice", async () => {
    tables.calendar_feeds = [{ token: TOKEN, profile_id: "p1", ministry_ids: null, include_birthdays: true }];
    missingColumn = "include_birthdays";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await call(TOKEN);
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).toContain("Sunday prayer");
    expect(body).not.toContain("Birthday");
    expect(selects).toContainEqual({ table: "calendar_feeds", columns: "profile_id, ministry_ids" });
    expect((await call(TOKEN)).status).toBe(200);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("[portal] calendar_feeds has no include_birthdays; migration not applied");
  });

  it("guard: an unknown token is a 404 with no birthday read", async () => {
    tables.calendar_feeds = [{ token: TOKEN, profile_id: "p1", ministry_ids: null, include_birthdays: true }];
    expect((await call(`${"Z".repeat(43)}.ics`)).status).toBe(404);
    expect(selects.some((s) => s.table === "profiles")).toBe(false);
  });
});
