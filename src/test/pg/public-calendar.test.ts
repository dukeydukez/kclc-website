import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { eventColumns, eventSchemaFor } from "@/lib/portal/calendar/schema";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

// Phase 2 Task 9 (migration 20261215000400): events.public_summary, the
// guard_event rule that sends a lead's retitle or summary edit of a confirmed
// public event back to Proposed, and portal.public_calendar() for the website.

type ChurchRole = "admin" | "leadership" | "staff" | "member";

const FAR = "2999-01-01";
const COLUMNS = [
  "id",
  "title",
  "public_summary",
  "starts_at",
  "ends_at",
  "all_day",
  "recurrence",
  "recurrence_until",
  "location_name",
  "ministry_name",
];
// A January 2027 window; the events below sit inside it unless they say otherwise.
const FROM = "2027-01-01T05:00:00Z";
const TO = "2027-02-01T05:00:00Z";
const CALENDAR = "select * from portal.public_calendar($1::timestamptz, $2::timestamptz)";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
}, 20_000);

afterEach(async () => {
  await db.close();
});

async function person(email: string, role: ChurchRole = "staff"): Promise<string> {
  const privileged = role === "admin" || role === "leadership";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = 'approved', church_role = $2::church_role, mfa_required_from = $3::date where id = $1",
    [rows[0].id, role, privileged ? FAR : null],
  );
  return rows[0].id;
}

async function ministry(slug: string, archived = false): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name, archived) values ($1, $1, $2) returning id",
    [slug, archived],
  );
  return rows[0].id;
}

async function lead(ministryId: string, profileId: string): Promise<void> {
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'lead')", [
    ministryId,
    profileId,
  ]);
}

async function locationId(name = "Main church area"): Promise<string> {
  const { rows } = await db.query<{ id: string }>("select id from public.locations where name = $1", [name]);
  return rows[0].id;
}

type EventSeed = {
  title?: string;
  summary?: string | null;
  status?: "proposed" | "confirmed" | "declined";
  visibility?: "staff" | "leadership" | "public";
  starts?: string;
  ends?: string;
  recurrence?: "none" | "weekly" | "monthly";
  until?: string | null;
  ministryId?: string | null;
  notes?: string | null;
};

/** Inserted as the migration owner (a trusted writer), so the guard keeps the given status. */
async function event(seed: EventSeed = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.events
       (title, public_summary, status, visibility, starts_at, ends_at, recurrence, recurrence_until, ministry_id, location_id, notes)
     values ($1, $2, $3::event_status, $4::event_visibility, $5, $6, $7::event_recurrence, $8, $9, $10, $11)
     returning id`,
    [
      seed.title ?? "Carol service",
      seed.summary === undefined ? "Join us for carols." : seed.summary,
      seed.status ?? "confirmed",
      seed.visibility ?? "public",
      seed.starts ?? "2027-01-10T15:00:00Z",
      seed.ends ?? "2027-01-10T17:00:00Z",
      seed.recurrence ?? "none",
      seed.until ?? null,
      seed.ministryId ?? null,
      await locationId(),
      seed.notes ?? null,
    ],
  );
  return rows[0].id;
}

async function statusOf(id: string): Promise<{ status: string; approved_by: string | null; approved_at: string | null }> {
  const { rows } = await db.query<{ status: string; approved_by: string | null; approved_at: string | null }>(
    "select status::text as status, approved_by, approved_at::text as approved_at from public.events where id = $1",
    [id],
  );
  return rows[0];
}

async function caught(promise: Promise<unknown>): Promise<{ code?: string; message?: string }> {
  try {
    await promise;
  } catch (error) {
    return error as { code?: string; message?: string };
  }
  return {};
}

/** Confirmed public event in a ministry `who` leads, stamped as approved by leadership. */
async function confirmedPublicEventLedBy(who: string): Promise<string> {
  const youth = await ministry("youth");
  await lead(youth, who);
  const approver = await person("pastor@example.com", "leadership");
  const id = await event({ ministryId: youth });
  await db.query("update public.events set approved_by = $2, approved_at = now() where id = $1", [id, approver]);
  return id;
}

describe("portal.public_calendar", () => {
  it("public_calendar returns only confirmed public events", async () => {
    const shown = await event({ title: "Carol service" });
    await event({ title: "Proposed public", status: "proposed" });
    await event({ title: "Declined public", status: "declined" });
    await event({ title: "Confirmed staff", visibility: "staff" });
    await event({ title: "Confirmed leadership", visibility: "leadership" });
    const rows = await (await asService(db))<{ id: string; title: string }>(CALENDAR, [FROM, TO]);
    expect(rows.map((r) => r.title)).toEqual(["Carol service"]);
    expect(rows[0].id).toBe(shown);
  });

  it("public_calendar’s columns are exactly the ten above", async () => {
    const youth = await ministry("youth");
    await event({ ministryId: youth, notes: "Private planning notes" });
    const rows = await (await asService(db))<Record<string, unknown>>(CALENDAR, [FROM, TO]);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]).sort()).toEqual([...COLUMNS].sort());
    expect(rows[0]).toMatchObject({
      public_summary: "Join us for carols.",
      location_name: "Main church area",
      ministry_name: "youth",
      recurrence: "none",
    });
    const declared = await db.query<{ names: string[] }>(
      "select proargnames as names from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'portal' and p.proname = 'public_calendar'",
    );
    expect(declared.rows[0].names).toEqual(["p_from", "p_to", ...COLUMNS]);
  });

  it("an archived ministry gives a null name; a church-wide event has none", async () => {
    const old = await ministry("old-choir", true);
    await event({ title: "Archived ministry event", ministryId: old });
    await event({ title: "Church-wide event", ministryId: null, starts: "2027-01-12T15:00:00Z", ends: "2027-01-12T17:00:00Z" });
    const rows = await (await asService(db))<{ title: string; ministry_name: string | null }>(CALENDAR, [FROM, TO]);
    expect(rows).toEqual([
      expect.objectContaining({ title: "Archived ministry event", ministry_name: null }),
      expect.objectContaining({ title: "Church-wide event", ministry_name: null }),
    ]);
  });

  it("anon and authenticated cannot execute public_calendar; anon still reads no events", async () => {
    await event();
    const anon = await asAnon(db);
    expect((await caught(anon(CALENDAR, [FROM, TO]))).code).toBe("42501");
    const staff = await asUser(db, await person("staff@example.com"));
    expect((await caught(staff(CALENDAR, [FROM, TO]))).code).toBe("42501");
    const leader = await asUser(db, await person("leader@example.com", "leadership"), { aal: "aal2" });
    expect((await caught(leader(CALENDAR, [FROM, TO]))).code).toBe("42501");

    const read = await caught(anon("select id from public.events"));
    if (read.code === undefined) {
      expect(await anon("select id from public.events")).toHaveLength(0);
    } else {
      expect(read.code).toBe("42501");
    }
    const grants = await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(
      `select has_function_privilege('anon', 'portal.public_calendar(timestamptz, timestamptz)', 'execute') as anon,
              has_function_privilege('authenticated', 'portal.public_calendar(timestamptz, timestamptz)', 'execute') as authenticated,
              has_function_privilege('service_role', 'portal.public_calendar(timestamptz, timestamptz)', 'execute') as service`,
    );
    expect(grants.rows[0]).toEqual({ anon: false, authenticated: false, service: true });
  });

  it("a weekly public series that started before p_from is returned", async () => {
    await event({
      title: "Thursday prayer",
      starts: "2026-11-05T23:00:00Z",
      ends: "2026-11-06T00:00:00Z",
      recurrence: "weekly",
      until: "2027-03-31",
    });
    await event({
      title: "Ended series",
      starts: "2026-09-03T23:00:00Z",
      ends: "2026-09-04T00:00:00Z",
      recurrence: "weekly",
      until: "2026-12-31",
    });
    await event({ title: "Starts after the window", starts: "2027-02-04T23:00:00Z", ends: "2027-02-05T00:00:00Z", recurrence: "weekly", until: "2027-06-30" });
    await event({ title: "One-off before the window", starts: "2026-12-20T15:00:00Z", ends: "2026-12-20T17:00:00Z" });
    const rows = await (await asService(db))<{ title: string; recurrence: string; recurrence_until: string }>(CALENDAR, [FROM, TO]);
    expect(rows.map((r) => r.title)).toEqual(["Thursday prayer"]);
    expect(rows[0].recurrence).toBe("weekly");
  });

  it("a series running to p_from's Toronto date is still returned", async () => {
    await event({ title: "Last night", starts: "2026-12-03T23:00:00Z", ends: "2026-12-04T00:00:00Z", recurrence: "weekly", until: "2027-01-01" });
    const rows = await (await asService(db))<{ title: string }>(CALENDAR, [FROM, TO]);
    expect(rows.map((r) => r.title)).toEqual(["Last night"]);
  });

  it("caps the window at 400 days from p_from", async () => {
    await event({ title: "Inside the cap", starts: "2027-12-01T15:00:00Z", ends: "2027-12-01T17:00:00Z" });
    await event({ title: "Past the cap", starts: "2028-03-01T15:00:00Z", ends: "2028-03-01T17:00:00Z" });
    const rows = await (await asService(db))<{ title: string }>(CALENDAR, [FROM, "2029-01-01T05:00:00Z"]);
    expect(rows.map((r) => r.title)).toEqual(["Inside the cap"]);
  });
});

describe("guard_event: the website copy of a confirmed public event", () => {
  const RETITLE = "update public.events set title = $2 where id = $1 returning id";
  const RESUMMARIZE = "update public.events set public_summary = $2 where id = $1 returning id";

  it("a lead retitling a confirmed public event sends it back to proposed; leadership retitling keeps it confirmed", async () => {
    const leadId = await person("lead@example.com");
    const id = await confirmedPublicEventLedBy(leadId);
    await (await asUser(db, leadId))(RETITLE, [id, "Carol service (moved inside)"]);
    expect(await statusOf(id)).toEqual({ status: "proposed", approved_by: null, approved_at: null });

    const other = await event({ title: "Easter sunrise" });
    const leader = await asUser(db, await person("leader@example.com", "leadership"), { aal: "aal2" });
    await leader(RETITLE, [other, "Easter sunrise service"]);
    expect((await statusOf(other)).status).toBe("confirmed");
  });

  it("a lead editing public_summary of a confirmed public event sends it back to proposed", async () => {
    const leadId = await person("lead@example.com");
    const id = await confirmedPublicEventLedBy(leadId);
    await (await asUser(db, leadId))(RESUMMARIZE, [id, "Bring a friend."]);
    expect(await statusOf(id)).toEqual({ status: "proposed", approved_by: null, approved_at: null });
  });

  it.each([
    ["with a summary", "Join us for carols."],
    ["without a summary", null],
  ])("a lead taking a confirmed public event off the website (%s) keeps it confirmed", async (_label, summary) => {
    const leadId = await person("lead@example.com");
    const id = await confirmedPublicEventLedBy(leadId);
    await db.query("update public.events set public_summary = $2 where id = $1", [id, summary]);
    // What saveEvent writes for "All staff": the summary is cleared with the visibility.
    await (await asUser(db, leadId))("update public.events set visibility = 'staff', public_summary = null where id = $1", [id]);
    const after = await statusOf(id);
    expect(after.status).toBe("confirmed");
    expect(after.approved_by).not.toBeNull();
  });

  it("a lead editing only the notes of a confirmed public event keeps it confirmed", async () => {
    const leadId = await person("lead@example.com");
    const id = await confirmedPublicEventLedBy(leadId);
    await (await asUser(db, leadId))("update public.events set notes = 'Chairs from the hall' where id = $1", [id]);
    expect((await statusOf(id)).status).toBe("confirmed");
  });

  it("a lead retitling a confirmed staff event keeps it confirmed (0800 behaviour unchanged)", async () => {
    const leadId = await person("lead@example.com");
    const youth = await ministry("youth");
    await lead(youth, leadId);
    const id = await event({ visibility: "staff", summary: null, ministryId: youth });
    await (await asUser(db, leadId))(RETITLE, [id, "Staff lunch"]);
    expect((await statusOf(id)).status).toBe("confirmed");
  });

  it("a lead still can't make an event public", async () => {
    const leadId = await person("lead@example.com");
    const youth = await ministry("youth");
    await lead(youth, leadId);
    const id = await event({ visibility: "staff", summary: null, ministryId: youth });
    const q: Query = await asUser(db, leadId);
    const refused = await caught(q("update public.events set visibility = 'public' where id = $1", [id]));
    expect(refused.code).toBe("42501");
  });

  it("public_summary is capped at 500 characters", async () => {
    expect((await caught(event({ summary: "x".repeat(501) }))).code).toBe("23514");
    await event({ summary: "x".repeat(500) });
  });

  it("lead saves a retitle of a confirmed public event through saveEvent; it comes back Proposed", async () => {
    const leadId = await person("lead@example.com");
    const id = await confirmedPublicEventLedBy(leadId);
    const youth = (await db.query<{ ministry_id: string }>("select ministry_id from public.events where id = $1", [id])).rows[0].ministry_id;
    // The exact values saveEvent parses and writes for a lead editing this public event.
    const parsed = eventSchemaFor({ canPublish: false, currentVisibility: "public" }).parse({
      title: "Carol service (moved inside)",
      allDay: false,
      startDate: "2027-01-10",
      startTime: "10:00",
      endDate: "2027-01-10",
      endTime: "12:00",
      recurrence: "none",
      recurrenceUntil: "",
      locationId: await locationId(),
      ministryId: youth,
      priority: "",
      supportTeams: [],
      visibility: "public",
      publicSummary: "Join us for carols.",
      notes: "",
    });
    const columns = eventColumns(parsed);
    const assignments = Object.keys(columns).map((k) => `${k} = r.${k}`).join(", ");
    const updated = await (await asUser(db, leadId))(
      `update public.events e set ${assignments}
         from jsonb_populate_record(null::public.events, $2::jsonb) r
        where e.id = $1 returning e.id`,
      [id, JSON.stringify(columns)],
    );
    expect(updated).toHaveLength(1);
    expect(await statusOf(id)).toEqual({ status: "proposed", approved_by: null, approved_at: null });
  });
});

describe("audit_public_event: every website-facing change is audited", () => {
  type AuditRow = { action: string; actor_id: string | null; target_type: string; target_id: string; detail: Record<string, unknown> };

  async function auditFor(id: string): Promise<AuditRow[]> {
    const { rows } = await db.query<AuditRow>(
      "select action, actor_id, target_type, target_id, detail from public.audit_log where target_id = $1 order by id",
      [id],
    );
    return rows;
  }

  /** Runs `sql` and returns the audit rows it added for `id`. */
  async function added(id: string, run: () => Promise<unknown>): Promise<AuditRow[]> {
    const before = (await auditFor(id)).length;
    await run();
    return (await auditFor(id)).slice(before);
  }

  it("public on, confirmed, edited, off and deleted each write one row with the caller as actor", async () => {
    const leaderId = await person("leader@example.com", "leadership");
    const adminId = await person("admin@example.com", "admin");
    const leader = await asUser(db, leaderId, { aal: "aal2" });
    const admin = await asUser(db, adminId, { aal: "aal2" });
    const id = await event({ status: "proposed", visibility: "staff", summary: null });

    const on = await added(id, () =>
      leader("update public.events set visibility = 'public', public_summary = 'Join us.' where id = $1", [id]),
    );
    expect(on).toEqual([
      expect.objectContaining({ action: "event.public_on", actor_id: leaderId, target_type: "event", target_id: id }),
    ]);
    expect(on[0].detail).toMatchObject({ public_summary: "Join us.", old_public_summary: null, status: "proposed" });

    const confirmed = await added(id, () => leader("update public.events set status = 'confirmed' where id = $1", [id]));
    expect(confirmed).toEqual([expect.objectContaining({ action: "event.public_confirmed", actor_id: leaderId })]);

    const edited = await added(id, () =>
      leader("update public.events set title = 'Carols by candlelight' where id = $1", [id]),
    );
    expect(edited).toEqual([expect.objectContaining({ action: "event.public_edited", actor_id: leaderId })]);
    expect(edited[0].detail).toMatchObject({ title: "Carols by candlelight", old_title: "Carol service", status: "confirmed" });

    const off = await added(id, () =>
      leader("update public.events set visibility = 'staff', public_summary = null where id = $1", [id]),
    );
    expect(off).toEqual([expect.objectContaining({ action: "event.public_off", actor_id: leaderId })]);
    expect(off[0].detail).toMatchObject({ old_public_summary: "Join us.", public_summary: null });

    await leader("update public.events set visibility = 'public', public_summary = 'Back on.' where id = $1", [id]);
    const deleted = await added(id, () => admin("delete from public.events where id = $1", [id]));
    expect(deleted).toEqual([expect.objectContaining({ action: "event.public_deleted", actor_id: adminId, target_id: id })]);
    expect(deleted[0].detail).toMatchObject({ old_title: "Carols by candlelight", old_public_summary: "Back on." });
  });

  it("an event inserted as public writes one event.public_on row: the caller as actor, null for the service role", async () => {
    const leaderId = await person("leader@example.com", "leadership");
    const leader = await asUser(db, leaderId, { aal: "aal2" });
    const insert = `insert into public.events (title, public_summary, status, visibility, starts_at, ends_at, location_id)
                    values ($1, 'Join us.', 'confirmed', 'public', '2027-01-10T15:00:00Z', '2027-01-10T17:00:00Z', $2) returning id`;
    const location = await locationId();

    const [{ id }] = await leader<{ id: string }>(insert, ["Carol service", location]);
    expect(await auditFor(id)).toEqual([
      expect.objectContaining({ action: "event.public_on", actor_id: leaderId, target_type: "event", target_id: id }),
    ]);
    expect((await auditFor(id))[0].detail).toMatchObject({ title: "Carol service", public_summary: "Join us.", old_title: null });

    const [{ id: serviceId }] = await (await asService(db))<{ id: string }>(insert, ["New year service", location]);
    expect(await auditFor(serviceId)).toEqual([
      expect.objectContaining({ action: "event.public_on", actor_id: null, target_id: serviceId }),
    ]);
  });

  it("a notes-only edit to a public event writes nothing", async () => {
    const leader = await asUser(db, await person("leader@example.com", "leadership"), { aal: "aal2" });
    const id = await event();
    const rows = await added(id, () => leader("update public.events set notes = 'Chairs from the hall' where id = $1", [id]));
    expect(rows).toEqual([]);
  });

  it("a lead's retitle that sends a public event back to proposed is audited as an edit by the lead", async () => {
    const leadId = await person("lead@example.com");
    const id = await confirmedPublicEventLedBy(leadId);
    const rows = await added(id, () =>
      asUser(db, leadId).then((q) => q("update public.events set title = 'Carols (inside)' where id = $1", [id])),
    );
    expect(rows).toEqual([expect.objectContaining({ action: "event.public_edited", actor_id: leadId })]);
    expect(rows[0].detail).toMatchObject({ status: "proposed", old_status: "confirmed" });
  });

  it("a staff-only event writes nothing: created, confirmed, edited or deleted", async () => {
    const leaderId = await person("leader@example.com", "leadership");
    const adminId = await person("admin@example.com", "admin");
    const leader = await asUser(db, leaderId, { aal: "aal2" });
    const id = await event({ status: "proposed", visibility: "staff", summary: null });
    await leader("update public.events set status = 'confirmed' where id = $1", [id]);
    await leader("update public.events set title = 'Staff lunch' where id = $1", [id]);
    await (await asUser(db, adminId, { aal: "aal2" }))("delete from public.events where id = $1", [id]);
    expect(await auditFor(id)).toEqual([]);
  });
});
