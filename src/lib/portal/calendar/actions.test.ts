import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string; message?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

// Chainable stand-in for the query builder; each await resolves with the next
// queued result for "<table>.<first op>".
let calls: Call[] = [];
let results: Record<string, Result[]> = {};
let role = "staff";
const rpc = vi.fn();
const getUser = vi.fn();
const sendPortalEmail = vi.fn();

const OPS = ["select", "insert", "update", "delete", "eq", "neq", "in", "lt", "or", "limit", "order", "maybeSingle", "single"];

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
  chain.then = (resolve: (r: Result) => void) => resolve(results[key]?.shift() ?? { data: [], error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from: (table: string) => builder(table),
    schema: (name: string) => ({ rpc: (fn: string, args?: unknown) => rpc(name, fn, args) }),
  }),
}));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));
const createPortalAdminClient = vi.fn(() => ({ from: (table: string) => builder(`admin:${table}`) }));
vi.mock("../supabase/admin", () => ({ createPortalAdminClient: () => createPortalAdminClient() }));
vi.mock("../email/send", () => ({ sendPortalEmail: (...a: unknown[]) => sendPortalEmail(...a) }));

const nudgePushDrain = vi.fn();
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain }));

const { approveEvent, checkEvent, declineEvent, deleteEvent, saveEvent } = await import("./actions");

const UID = "11111111-1111-4111-8111-111111111111";
const EVENT = "22222222-2222-4222-8222-222222222222";
const MAIN = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";

const form = {
  title: "Youth games night",
  allDay: false,
  startDate: "2027-03-14",
  startTime: "19:00",
  endDate: "2027-03-14",
  endTime: "21:00",
  recurrence: "none",
  recurrenceUntil: "",
  locationId: MAIN,
  ministryId: YOUTH,
  priority: "growth",
  supportTeams: ["media"],
  visibility: "staff",
  publicSummary: "",
  notes: "",
};

const BLACKOUTS = { data: [{ date: "2027-01-31", label: "All-staff meeting (proposed)", is_blackout: true }], error: null };
const LOCATIONS = { data: [{ id: MAIN, name: "Main church area", bookable: true }], error: null };
const inserts = () => calls.filter((c) => c.op === "insert");
const updates = () => calls.filter((c) => c.op === "update");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org/");
  calls = [];
  results = {};
  role = "staff";
  nudgePushDrain.mockClear();
  rpc.mockReset();
  rpc.mockImplementation(async (_schema: string, fn: string) => {
    if (fn === "my_access") return { data: [{ status: "approved", church_role: role, mfa_required_from: null }], error: null };
    return { data: null, error: null };
  });
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: UID } }, error: null });
  createPortalAdminClient.mockClear();
  sendPortalEmail.mockReset();
  sendPortalEmail.mockResolvedValue(true);
  revalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("saveEvent", () => {
  it("staff proposals insert as proposed with exact columns and Toronto times in UTC", async () => {
    results["key_dates.select"] = [BLACKOUTS];
    results["events.insert"] = [{ data: { id: EVENT }, error: null }];
    const out = await saveEvent(form);
    expect(out).toEqual({ ok: true, id: EVENT });
    expect(inserts()[0].args[0]).toEqual({
      title: "Youth games night",
      notes: null,
      starts_at: "2027-03-14T23:00:00.000Z",
      ends_at: "2027-03-15T01:00:00.000Z",
      all_day: false,
      recurrence: "none",
      recurrence_until: null,
      location_id: MAIN,
      ministry_id: YOUTH,
      priority: "growth",
      support_teams: ["media"],
      visibility: "staff",
      public_summary: null,
      status: "proposed",
    });
    expect(revalidatePath).not.toHaveBeenCalledWith("/events");
  });

  it("leadership events save as confirmed", async () => {
    role = "leadership";
    results["events.insert"] = [{ data: { id: EVENT }, error: null }];
    await saveEvent(form);
    expect((inserts()[0].args[0] as { status: string }).status).toBe("confirmed");
  });

  it("maps the trigger's blackout refusal to a start-date field error", async () => {
    results["key_dates.select"] = [{ data: [], error: null }];
    results["events.insert"] = [{ data: null, error: { code: "23514", message: "This date is reserved: All-staff meeting (proposed)" } }];
    const out = await saveEvent({ ...form, startDate: "2027-01-31", endDate: "2027-01-31" });
    expect(out).toMatchObject({
      ok: false,
      fieldErrors: { startDate: "This date is reserved: All-staff meeting (proposed). Choose another date." },
    });
  });

  it("refuses a weekly repeat that lands on a blackout before writing", async () => {
    results["key_dates.select"] = [BLACKOUTS];
    const out = await saveEvent({ ...form, startDate: "2027-01-03", endDate: "2027-01-03", recurrence: "weekly", recurrenceUntil: "2027-02-28" });
    expect(out).toMatchObject({ ok: false, fieldErrors: { recurrenceUntil: expect.stringContaining("January 31, 2027") } });
    expect(inserts()).toHaveLength(0);
  });

  it("staff can't make an event leadership-only or church-wide", async () => {
    const lead = await saveEvent({ ...form, visibility: "leadership" });
    expect(lead).toMatchObject({ ok: false, fieldErrors: { visibility: "Only leadership can make an event leadership-only." } });
    const wide = await saveEvent({ ...form, ministryId: "" });
    expect(wide).toMatchObject({ ok: false, fieldErrors: { ministryId: "Choose one of your ministries." } });
    expect(inserts()).toHaveLength(0);
  });

  it("returns field errors for invalid input without touching the database", async () => {
    const out = await saveEvent({ ...form, visibility: "public" });
    expect(out).toMatchObject({ ok: false, fieldErrors: { visibility: "Choose Staff or Leadership only." } });
    expect(calls).toHaveLength(0);
  });

  it("edits update only the event's own row and say when RLS refused", async () => {
    results["key_dates.select"] = [{ data: [], error: null }];
    results["events.update"] = [{ data: [], error: null }];
    const out = await saveEvent({ ...form, eventId: EVENT });
    expect(out).toMatchObject({ ok: false, error: "You can’t edit this event." });
    expect(updates()[0].args[0]).not.toHaveProperty("status");
    expect(calls).toContainEqual({ table: "events", op: "eq", args: ["id", EVENT] });
  });

  it("lead saves a retitle of a confirmed public event through saveEvent; it comes back Proposed", async () => {
    // The status change itself is guard_event's (src/test/pg/public-calendar.test.ts runs these columns as a lead).
    results["events.select"] = [{ data: { visibility: "public" }, error: null }];
    results["key_dates.select"] = [{ data: [], error: null }];
    results["events.update"] = [{ data: [{ id: EVENT }], error: null }];
    const out = await saveEvent({ ...form, title: "Youth games night (moved inside)", visibility: "public", publicSummary: "Games and snacks.", eventId: EVENT });
    expect(out).toEqual({ ok: true, id: EVENT });
    expect(calls).toContainEqual({ table: "events", op: "select", args: ["visibility"] });
    const sent = updates()[0].args[0] as Record<string, unknown>;
    expect(sent).toMatchObject({ title: "Youth games night (moved inside)", visibility: "public", public_summary: "Games and snacks." });
    expect(sent).not.toHaveProperty("status");
    expect(revalidatePath).toHaveBeenCalledWith("/events");
  });

  it("staff can't make an existing staff event public", async () => {
    results["events.select"] = [{ data: { visibility: "staff" }, error: null }];
    const out = await saveEvent({ ...form, visibility: "public", publicSummary: "Games.", eventId: EVENT });
    expect(out).toMatchObject({ ok: false, fieldErrors: { visibility: "Choose Staff or Leadership only." } });
    expect(updates()).toHaveLength(0);
  });

  it("leadership publishes an event with its summary and refreshes the website calendar", async () => {
    role = "leadership";
    results["events.insert"] = [{ data: { id: EVENT }, error: null }];
    await saveEvent({ ...form, visibility: "public", publicSummary: "Games, snacks and a short talk." });
    expect(inserts()[0].args[0]).toMatchObject({ visibility: "public", public_summary: "Games, snacks and a short talk.", status: "confirmed" });
    expect(revalidatePath).toHaveBeenCalledWith("/events");
  });

  it("taking an event off the website also refreshes the website calendar", async () => {
    role = "leadership";
    results["events.select"] = [{ data: { visibility: "public" }, error: null }];
    results["events.update"] = [{ data: [{ id: EVENT }], error: null }];
    await saveEvent({ ...form, visibility: "staff", publicSummary: "Old summary", eventId: EVENT });
    expect((updates()[0].args[0] as Record<string, unknown>).public_summary).toBeNull();
    expect(revalidatePath).toHaveBeenCalledWith("/events");
  });

  it("signed-out callers are refused", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await saveEvent(form)).toMatchObject({ ok: false, error: "Your session has ended. Sign in again to continue." });
  });
});

describe("approveEvent and declineEvent", () => {
  const ROW = { id: EVENT, title: "Youth games night", starts_at: "2027-03-14T23:00:00Z", ends_at: "2027-03-15T01:00:00Z", all_day: false, recurrence: "none", recurrence_until: null };
  const OWNER = "44444444-4444-4444-8444-444444444444";
  const OWNER_ROW = { data: { full_name: "Odette Fraser", email: "odette@example.com", status: "approved" }, error: null };
  const decided = (status: string, approvedBy = UID) => ({ data: { status, approved_by: approvedBy, owner_id: OWNER }, error: null });
  const adminCalls = () => calls.filter((c) => c.table.startsWith("admin:"));

  /** The re-read as the user, then the owner's address with the admin client. */
  function decisionStands(status: string) {
    results["events.select"] = [decided(status)];
    results["admin:profiles.select"] = [OWNER_ROW];
  }

  it.each([
    ["approve", () => approveEvent(EVENT), "confirmed"],
    ["decline", () => declineEvent(EVENT), "declined"],
  ])("%s refreshes the website calendar only for a public event", async (_label, act, status) => {
    role = "leadership";
    results["events.update"] = [{ data: { ...ROW, visibility: "public" }, error: null }];
    decisionStands(status);
    await act();
    expect(revalidatePath).toHaveBeenCalledWith("/events");

    revalidatePath.mockReset();
    results["events.update"] = [{ data: { ...ROW, visibility: "staff" }, error: null }];
    decisionStands(status);
    await act();
    expect(revalidatePath).not.toHaveBeenCalledWith("/events");
  });

  it("staff can't approve, and nothing is written", async () => {
    expect(await approveEvent(EVENT)).toEqual({ ok: false, error: "Only leadership can approve or decline events." });
    expect(updates()).toHaveLength(0);
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it.each([
    ["approve", () => approveEvent(EVENT), "confirmed"],
    ["decline", () => declineEvent(EVENT, "Clashes with Easter Sunday"), "declined"],
  ])("%s nudges the alert drain once after the decision is saved", async (_label, act, status) => {
    role = "leadership";
    results["events.update"] = [{ data: ROW, error: null }];
    decisionStands(status);
    expect((await act()).ok).toBe(true);
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
  });

  it("a bad id or an over-long reason never nudges", async () => {
    role = "leadership";
    expect((await approveEvent("not-a-uuid")).ok).toBe(false);
    expect((await declineEvent(EVENT, "x".repeat(501))).ok).toBe(false);
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("leadership approves and the owner is emailed", async () => {
    role = "leadership";
    results["events.update"] = [{ data: ROW, error: null }];
    decisionStands("confirmed");
    const out = await approveEvent(EVENT);
    expect(updates()[0].args[0]).toEqual({ status: "confirmed" });
    expect(calls).toContainEqual({ table: "events", op: "select", args: ["status, approved_by, owner_id"] });
    expect(calls).toContainEqual({ table: "admin:profiles", op: "select", args: ["full_name, email, status"] });
    expect(calls).toContainEqual({ table: "admin:profiles", op: "eq", args: ["id", OWNER] });
    const message = sendPortalEmail.mock.calls[0][0];
    expect(message.to).toBe("odette@example.com");
    expect(message.subject).toBe("Approved: Youth games night");
    expect(message.text).toContain("Sunday, March 14, 2027, 7:00 PM – 9:00 PM");
    expect(out).toEqual({ ok: true, message: "Approved. We emailed the owner." });
  });

  it("decline sends the reason and still succeeds when email fails", async () => {
    role = "admin";
    sendPortalEmail.mockResolvedValue(false);
    results["events.update"] = [{ data: ROW, error: null }];
    decisionStands("declined");
    const out = await declineEvent(EVENT, "Clashes with Easter Sunday");
    expect(updates()[0].args[0]).toEqual({ status: "declined" });
    expect(sendPortalEmail.mock.calls[0][0].text).toContain("Reason: Clashes with Easter Sunday");
    expect(out).toEqual({ ok: true, message: "Declined. We couldn’t email the owner." });
  });

  it("an unknown or invalid id is refused", async () => {
    role = "leadership";
    expect(await approveEvent("not-a-uuid")).toMatchObject({ ok: false });
    results["events.update"] = [{ data: null, error: null }];
    results["events.select"] = [{ data: null, error: null }];
    expect(await approveEvent(EVENT)).toEqual({ ok: false, error: "We couldn’t find that event." });
  });

  it("only updates when the status actually changes", async () => {
    role = "leadership";
    results["events.update"] = [{ data: ROW, error: null }];
    await approveEvent(EVENT);
    expect(calls).toContainEqual({ table: "events", op: "neq", args: ["status", "confirmed"] });
  });

  it("a repeat approve is a no-op that sends no email", async () => {
    role = "leadership";
    results["events.update"] = [{ data: null, error: null }];
    results["events.select"] = [{ data: { status: "confirmed" }, error: null }];
    const out = await approveEvent(EVENT);
    expect(out).toEqual({ ok: true, message: "Already approved. No email sent." });
    expect(sendPortalEmail).not.toHaveBeenCalled();
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("a repeat decline is a no-op that sends no email", async () => {
    role = "leadership";
    results["events.update"] = [{ data: null, error: null }];
    results["events.select"] = [{ data: { status: "declined" }, error: null }];
    expect(await declineEvent(EVENT)).toEqual({ ok: true, message: "Already declined. No email sent." });
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it.each([
    ["someone else made the decision", decided("confirmed", "55555555-5555-4555-8555-555555555555")],
    ["the status isn't the one just set", decided("declined")],
    ["the event can't be re-read", { data: null, error: null }],
    ["the re-read fails", { data: null, error: { code: "500" } }],
  ])("never reads the owner's email when %s", async (_label, reread) => {
    role = "leadership";
    results["events.update"] = [{ data: ROW, error: null }];
    results["events.select"] = [reread];
    results["admin:profiles.select"] = [OWNER_ROW];
    const out = await approveEvent(EVENT);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(adminCalls()).toHaveLength(0);
    expect(sendPortalEmail).not.toHaveBeenCalled();
    expect(out).toEqual({ ok: true, message: "Approved. We couldn’t email the owner." });
  });

  it("sends nothing when the owner is no longer approved", async () => {
    role = "leadership";
    results["events.update"] = [{ data: ROW, error: null }];
    results["events.select"] = [decided("confirmed")];
    results["admin:profiles.select"] = [{ data: { full_name: "M", email: "m@example.com", status: "suspended" }, error: null }];
    expect(await approveEvent(EVENT)).toEqual({ ok: true, message: "Approved. We couldn’t email the owner." });
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("caps the decline reason at 500 characters", async () => {
    role = "leadership";
    expect(await declineEvent(EVENT, "x".repeat(501))).toMatchObject({ ok: false });
    expect(updates()).toHaveLength(0);
  });
});

describe("deleteEvent", () => {
  it("says who can delete when RLS removes nothing", async () => {
    results["events.delete"] = [{ data: [], error: null }];
    expect(await deleteEvent(EVENT)).toEqual({ ok: false, error: "Only the ministry lead or an admin can delete this event." });
  });

  it("deletes by id", async () => {
    results["events.delete"] = [{ data: [{ id: EVENT, visibility: "staff" }], error: null }];
    expect(await deleteEvent(EVENT)).toEqual({ ok: true, message: "Event deleted." });
    expect(revalidatePath).not.toHaveBeenCalledWith("/events");
  });

  it("deleting a public event refreshes the website calendar", async () => {
    results["events.delete"] = [{ data: [{ id: EVENT, visibility: "public" }], error: null }];
    expect(await deleteEvent(EVENT)).toEqual({ ok: true, message: "Event deleted." });
    expect(revalidatePath).toHaveBeenCalledWith("/events");
  });
});

describe("checkEvent", () => {
  it("groups clashes by event and flags lead time and blackouts", async () => {
    results["locations.select"] = [LOCATIONS];
    results["key_dates.select"] = [{ data: [{ date: "2027-03-14", label: "Watch Night", is_blackout: true }], error: null }];
    results["events.select"] = [
      {
        data: [
          {
            id: "youth-night",
            title: "Youth Night",
            notes: null,
            starts_at: "2027-01-03T23:30:00Z",
            ends_at: "2027-01-04T01:30:00Z",
            all_day: false,
            recurrence: "weekly",
            recurrence_until: "2027-12-31",
            status: "confirmed",
            visibility: "staff",
            ministry_id: null,
            location_id: MAIN,
            support_teams: [],
            priority: null,
            owner_id: null,
          },
        ],
        error: null,
      },
    ];
    const out = await checkEvent({ ...form, recurrence: "weekly", recurrenceUntil: "2027-03-28" });
    expect(out.groups).toEqual([{ eventId: "youth-night", title: "Youth Night", count: 3, first: "2027-03-14T22:30:00.000Z" }]); // 6:30 PM stays 6:30 PM after the change
    expect(out.clashes).toHaveLength(3);
    expect(out.incomplete).toBe(false);
    expect(out.blackout).toEqual({ startDate: "This date is reserved: Watch Night. Choose another date." });
    expect(typeof out.leadTime).toBe("boolean");
  });

  it("fails closed when a read fails", async () => {
    results["locations.select"] = [{ data: null, error: { code: "500" } }];
    const out = await checkEvent(form);
    expect(out.incomplete).toBe(true);
  });
});
