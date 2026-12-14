import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

type Status = "pending" | "approved" | "declined" | "suspended";
type ChurchRole = "super_admin" | "admin" | "leadership" | "staff" | "member";

const RLS_EVENTS = /new row violates row-level security policy for table "events"/;
const RLS_FEEDS = /new row violates row-level security policy for table "calendar_feeds"/;
const RESERVED = "This date is reserved: All-staff meeting (proposed)";
const ONLY_LEADERSHIP = /only leadership can confirm or decline events/;
const URL_SAFE_43 = /^[A-Za-z0-9_-]{43}$/;

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

// Setup runs as the superuser, the way GoTrue and the dashboard would.
async function person(
  email: string,
  status: Status,
  role: ChurchRole = "staff",
  mfaRequiredFrom: string | null = null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  const id = rows[0].id;
  await db.query(
    `update public.profiles
        set status = $2::account_status, church_role = $3::church_role, mfa_required_from = coalesce($4::date, case when $3::church_role in ('super_admin', 'admin', 'leadership') then '2999-01-01'::date end)
      where id = $1`,
    [id, status, role, mfaRequiredFrom],
  );
  return id;
}

async function ministry(slug: string, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $2) returning id",
    [slug, name],
  );
  return rows[0].id;
}

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)",
    [ministryId, profileId, role],
  );
}

type EventInput = {
  ministryId: string | null;
  title?: string;
  startsAt?: string;
  endsAt?: string;
  status?: "proposed" | "confirmed" | "declined";
  visibility?: "staff" | "leadership" | "public";
  createdBy?: string | null;
};

type EventRow = {
  id: string;
  status: string;
  created_by: string;
  owner_id: string;
  approved_by: string | null;
  approved_at: string | null;
};

const RETURNING = "id, status::text, created_by, owner_id, approved_by, approved_at";

function propose(q: Query, input: EventInput): Promise<EventRow[]> {
  return q<EventRow>(
    `insert into public.events
       (title, starts_at, ends_at, ministry_id, status, visibility, created_by)
     values ($1, $2, $3, $4, $5::event_status, $6::event_visibility, $7)
     returning ${RETURNING}`,
    [
      input.title ?? "Youth night",
      input.startsAt ?? "2027-02-12 19:00:00-05",
      input.endsAt ?? "2027-02-12 21:00:00-05",
      input.ministryId,
      input.status ?? "proposed",
      input.visibility ?? "staff",
      input.createdBy ?? null,
    ],
  );
}

async function eventAs(id: string): Promise<EventRow> {
  const { rows } = await db.query<EventRow>(`select ${RETURNING} from public.events where id = $1`, [
    id,
  ]);
  return rows[0];
}

describe("portal calendar schema", () => {
  it("seeds the three locations and the four quarterly blackout dates", async () => {
    const { rows: locations } = await db.query<{ name: string; bookable: boolean }>(
      "select name, bookable from public.locations order by name",
    );
    expect(locations).toEqual([
      { name: "Main church area", bookable: true },
      { name: "Off-site", bookable: false },
      { name: "Online", bookable: false },
    ]);

    const { rows: keyDates } = await db.query<{ date: string; label: string; is_blackout: boolean }>(
      "select date::text, label, is_blackout from public.key_dates order by date",
    );
    expect(keyDates).toEqual(
      ["2027-01-31", "2027-04-25", "2027-07-25", "2027-10-31"].map((date) => ({
        date,
        label: "All-staff meeting (proposed)",
        is_blackout: true,
      })),
    );
  });

  it("team member proposes event; status stays proposed even if they send confirmed", async () => {
    const youth = await ministry("youth", "Youth");
    const member = await person("team@kclc.test", "approved");
    await join(youth, member, "team");

    const [row] = await propose(await asUser(db, member), {
      ministryId: youth,
      status: "confirmed",
    });

    expect(row.status).toBe("proposed");
    expect(row.created_by).toBe(member);
    expect(row.owner_id).toBe(member);
    expect(row.approved_by).toBeNull();
    expect(row.approved_at).toBeNull();
  });

  it("staff cannot confirm; leadership can and approved_by is set", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, lead, "lead");

    const asLead = await asUser(db, lead);
    const [row] = await propose(asLead, { ministryId: youth });

    await expect(
      asLead("update public.events set status = 'confirmed' where id = $1", [row.id]),
    ).rejects.toThrow(ONLY_LEADERSHIP);
    await expect(
      asLead("update public.events set status = 'declined' where id = $1", [row.id]),
    ).rejects.toThrow(ONLY_LEADERSHIP);
    expect((await eventAs(row.id)).status).toBe("proposed");

    const asLeader = await asUser(db, leader);
    const [confirmed] = await asLeader<EventRow>(
      `update public.events set status = 'confirmed' where id = $1 returning ${RETURNING}`,
      [row.id],
    );
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.approved_by).toBe(leader);
    expect(confirmed.approved_at).not.toBeNull();
  });

  it("lead moving a confirmed event's time resets it to proposed", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, lead, "lead");

    const asLead = await asUser(db, lead);
    const [row] = await propose(asLead, { ministryId: youth });
    await (await asUser(db, leader))("update public.events set status = 'confirmed' where id = $1", [
      row.id,
    ]);

    const [moved] = await asLead<EventRow>(
      `update public.events
          set starts_at = '2027-02-13 19:00:00-05', ends_at = '2027-02-13 21:00:00-05'
        where id = $1 returning ${RETURNING}`,
      [row.id],
    );
    expect(moved.status).toBe("proposed");
    expect(moved.approved_by).toBeNull();
    expect(moved.approved_at).toBeNull();

    // A title-only edit doesn't touch the approval.
    await (await asUser(db, leader))("update public.events set status = 'confirmed' where id = $1", [
      row.id,
    ]);
    await asLead("update public.events set title = 'Youth night (pizza)' where id = $1", [row.id]);
    expect((await eventAs(row.id)).status).toBe("confirmed");

    // Changing the location resets it too.
    const { rows: loc } = await db.query<{ id: string }>(
      "select id from public.locations where name = 'Online'",
    );
    await asLead("update public.events set location_id = $2 where id = $1", [row.id, loc[0].id]);
    expect((await eventAs(row.id)).status).toBe("proposed");
  });

  it("leadership moving a confirmed event keeps it confirmed", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, lead, "lead");

    const [row] = await propose(await asUser(db, lead), { ministryId: youth });
    const asLeader = await asUser(db, leader);
    await asLeader("update public.events set status = 'confirmed' where id = $1", [row.id]);

    const [moved] = await asLeader<EventRow>(
      `update public.events
          set starts_at = '2027-02-13 19:00:00-05', ends_at = '2027-02-13 21:00:00-05'
        where id = $1 returning ${RETURNING}`,
      [row.id],
    );
    expect(moved.status).toBe("confirmed");
    expect(moved.approved_by).toBe(leader);
  });

  it("proposal on January 31, 2027 is refused with the label", async () => {
    const youth = await ministry("youth", "Youth");
    const member = await person("team@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, member, "team");

    // 11:30 PM Toronto on January 31 is February 1 in UTC; it still lands on the blackout.
    await expect(
      propose(await asUser(db, member), {
        ministryId: youth,
        startsAt: "2027-01-31 23:00:00-05",
        endsAt: "2027-01-31 23:30:00-05",
      }),
    ).rejects.toThrow(RESERVED);

    // Moving an existing proposal onto the blackout is refused the same way.
    const asMember = await asUser(db, member);
    const [row] = await propose(asMember, { ministryId: youth });
    await expect(
      asMember(
        `update public.events
            set starts_at = '2027-01-31 10:00:00-05', ends_at = '2027-01-31 12:00:00-05'
          where id = $1`,
        [row.id],
      ),
    ).rejects.toThrow(RESERVED);

    // Leadership may book the reserved date (it's their meeting).
    const [booked] = await propose(await asUser(db, leader), {
      ministryId: null,
      title: "All-staff meeting",
      startsAt: "2027-01-31 10:00:00-05",
      endsAt: "2027-01-31 12:00:00-05",
      status: "confirmed",
    });
    expect(booked.status).toBe("confirmed");
    expect(booked.approved_by).toBe(leader);
  });

  it("a multi-day event crossing a blackout date is refused", async () => {
    const youth = await ministry("youth", "Youth");
    const member = await person("team@kclc.test", "approved");
    await join(youth, member, "team");

    await expect(
      propose(await asUser(db, member), {
        ministryId: youth,
        title: "Youth retreat",
        startsAt: "2027-04-24 17:00:00-04",
        endsAt: "2027-04-26 12:00:00-04",
      }),
    ).rejects.toThrow(RESERVED);
  });

  it("an event ending at midnight as the blackout day begins is allowed", async () => {
    const youth = await ministry("youth", "Youth");
    const member = await person("team@kclc.test", "approved");
    await join(youth, member, "team");
    const asMember = await asUser(db, member);

    const [row] = await propose(asMember, {
      ministryId: youth,
      title: "Saturday lock-in",
      startsAt: "2027-07-24 20:00:00-04",
      endsAt: "2027-07-25 00:00:00-04",
    });
    expect(row.status).toBe("proposed");

    // One minute later covers July 25 and is refused.
    await expect(
      propose(asMember, {
        ministryId: youth,
        startsAt: "2027-07-24 20:00:00-04",
        endsAt: "2027-07-25 00:01:00-04",
      }),
    ).rejects.toThrow(RESERVED);
  });

  it("staff cannot read leadership-visibility events", async () => {
    const leader = await person("leader@kclc.test", "approved", "leadership");
    const staff = await person("staff@kclc.test", "approved");
    const pending = await person("pending@kclc.test", "pending");

    await propose(await asUser(db, leader), {
      ministryId: null,
      title: "Board prep",
      visibility: "leadership",
    });
    await propose(await asUser(db, leader), { ministryId: null, title: "Church picnic" });

    const asStaff = await asUser(db, staff);
    const seen = await asStaff<{ title: string }>("select title from public.events order by title");
    expect(seen).toEqual([{ title: "Church picnic" }]);

    const asLeader = await asUser(db, leader);
    expect(await asLeader("select id from public.events")).toHaveLength(2);

    expect(await (await asUser(db, pending))("select id from public.events")).toHaveLength(0);
    await expect((await asAnon(db))("select id from public.events")).rejects.toThrow(
      /permission denied for table events/,
    );
  });

  it("leadership past their two-factor date reads no events at aal1", async () => {
    const leader = await person("leader@kclc.test", "approved", "leadership", "2026-01-01");
    await propose(await asUser(db, leader, { aal: "aal2" }), { ministryId: null });

    expect(await (await asUser(db, leader))("select id from public.events")).toHaveLength(0);
    expect(await (await asUser(db, leader))("select id from public.key_dates")).toHaveLength(0);
    expect(
      await (await asUser(db, leader, { aal: "aal2" }))("select id from public.events"),
    ).toHaveLength(1);
  });

  it("refuses forged created_by and approval stamps, and proposals outside your ministries", async () => {
    const youth = await ministry("youth", "Youth");
    const worship = await ministry("worship", "Worship");
    const member = await person("team@kclc.test", "approved");
    const other = await person("other@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, member, "team");
    await join(youth, other, "team");
    const asMember = await asUser(db, member);

    // Insert: created_by is forced to the caller whatever they send.
    const [row] = await propose(asMember, { ministryId: youth, createdBy: other });
    expect(row.created_by).toBe(member);

    // Update: created_by and the approval stamps can't be rewritten.
    await expect(
      asMember("update public.events set created_by = $2 where id = $1", [row.id, other]),
    ).rejects.toThrow(/event creator and approval fields are read-only/);
    await expect(
      asMember("update public.events set approved_by = $2, approved_at = now() where id = $1", [
        row.id,
        leader,
      ]),
    ).rejects.toThrow(/event creator and approval fields are read-only/);

    // Proposals only for your own ministries; church-wide needs leadership.
    await expect(propose(asMember, { ministryId: worship })).rejects.toThrow(RLS_EVENTS);
    await expect(propose(asMember, { ministryId: null })).rejects.toThrow(RLS_EVENTS);

    // Moving your event into a ministry you aren't in is refused.
    await expect(
      asMember("update public.events set ministry_id = $2 where id = $1", [row.id, worship]),
    ).rejects.toThrow(/you are not a member of that ministry/);

    expect(await eventAs(row.id)).toMatchObject({
      created_by: member,
      approved_by: null,
      approved_at: null,
    });
  });

  it("update is limited to the ministry lead, the creator and leadership; delete to a lead or an admin", async () => {
    const youth = await ministry("youth", "Youth");
    const creator = await person("creator@kclc.test", "approved");
    const teammate = await person("teammate@kclc.test", "approved");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    const admin = await person("admin@kclc.test", "approved", "admin");
    await join(youth, creator, "team");
    await join(youth, teammate, "team");
    await join(youth, lead, "lead");

    const [row] = await propose(await asUser(db, creator), { ministryId: youth });
    const rename = (q: Query, title: string) =>
      q<{ id: string }>("update public.events set title = $2 where id = $1 returning id", [
        row.id,
        title,
      ]);

    expect(await rename(await asUser(db, teammate), "Teammate edit")).toHaveLength(0);
    expect(await rename(await asUser(db, creator), "Creator edit")).toHaveLength(1);
    expect(await rename(await asUser(db, lead), "Lead edit")).toHaveLength(1);
    expect(await rename(await asUser(db, leader), "Leader edit")).toHaveLength(1);

    const remove = (q: Query) =>
      q<{ id: string }>("delete from public.events where id = $1 returning id", [row.id]);
    expect(await remove(await asUser(db, creator))).toHaveLength(0);
    expect(await remove(await asUser(db, leader))).toHaveLength(0);
    expect(await remove(await asUser(db, lead))).toHaveLength(1);

    const [second] = await propose(await asUser(db, creator), { ministryId: youth });
    expect(
      await (await asUser(db, admin))("delete from public.events where id = $1 returning id", [
        second.id,
      ]),
    ).toHaveLength(1);
  });

  it("generates a 43-character URL-safe feed token the client can never choose", async () => {
    const staff = await person("staff@kclc.test", "approved");
    const asStaff = await asUser(db, staff);

    // A client-supplied token is refused on insert.
    await expect(
      asStaff("insert into public.calendar_feeds (profile_id, token) values ($1, $2)", [
        staff,
        "a".repeat(43),
      ]),
    ).rejects.toThrow(/permission denied for table calendar_feeds/);

    const [feed] = await asStaff<{ token: string }>(
      "insert into public.calendar_feeds (profile_id) values ($1) returning token",
      [staff],
    );
    expect(feed.token).toMatch(URL_SAFE_43);

    // ...and on update, even with a well-formed value.
    await expect(
      asStaff("update public.calendar_feeds set token = $2 where profile_id = $1", [
        staff,
        "a".repeat(43),
      ]),
    ).rejects.toThrow(/permission denied for table calendar_feeds/);

    // The owner can still change which ministries the feed carries.
    expect(
      await asStaff(
        "update public.calendar_feeds set ministry_ids = '{}' where profile_id = $1 returning profile_id",
        [staff],
      ),
    ).toHaveLength(1);

    // Rotation happens in the database and returns a fresh token.
    const [rotated] = await asStaff<{ token: string }>(
      "select portal.rotate_calendar_feed() as token",
    );
    expect(rotated.token).toMatch(URL_SAFE_43);
    expect(rotated.token).not.toBe(feed.token);
    const [stored] = await asStaff<{ token: string }>("select token from public.calendar_feeds");
    expect(stored.token).toBe(rotated.token);

    // Rotating without a feed is refused, not silently created.
    const other = await person("other@kclc.test", "approved");
    await expect(
      (await asUser(db, other))("select portal.rotate_calendar_feed()"),
    ).rejects.toThrow(/no calendar feed to rotate/);

    // The table check still guards trusted writers.
    const service = await asService(db);
    await expect(
      service("update public.calendar_feeds set token = $2 where profile_id = $1", [
        staff,
        "a".repeat(42),
      ]),
    ).rejects.toThrow(/calendar_feeds_token_check/);
    await expect(
      service("update public.calendar_feeds set token = $2 where profile_id = $1", [
        staff,
        "+/".repeat(22),
      ]),
    ).rejects.toThrow(/calendar_feeds_token_check/);
  });

  it("leadership past their two-factor date can't rotate a feed at aal1", async () => {
    const leader = await person("leader@kclc.test", "approved", "leadership", "2026-01-01");
    await (await asService(db))("insert into public.calendar_feeds (profile_id) values ($1)", [
      leader,
    ]);
    await expect(
      (await asUser(db, leader))("select portal.rotate_calendar_feed()"),
    ).rejects.toThrow(/no calendar feed to rotate/);
  });

  it("user cannot read another user's calendar_feeds token", async () => {
    const alice = await person("alice@kclc.test", "approved");
    const bob = await person("bob@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    const admin = await person("admin@kclc.test", "approved", "super_admin");
    const service = await asService(db);
    await service("insert into public.calendar_feeds (profile_id) values ($1), ($2)", [alice, bob]);

    const asAlice = await asUser(db, alice);
    const mine = await asAlice<{ profile_id: string }>(
      "select profile_id from public.calendar_feeds",
    );
    expect(mine).toEqual([{ profile_id: alice }]);
    expect(
      await (await asUser(db, leader))("select token from public.calendar_feeds"),
    ).toHaveLength(0);
    expect(await (await asUser(db, admin))("select token from public.calendar_feeds")).toHaveLength(
      0,
    );

    // Nor create, change or delete someone else's.
    await expect(
      asAlice("insert into public.calendar_feeds (profile_id) values ($1)", [leader]),
    ).rejects.toThrow(RLS_FEEDS);
    expect(
      await asAlice(
        "update public.calendar_feeds set ministry_ids = '{}' where profile_id = $1 returning profile_id",
        [bob],
      ),
    ).toHaveLength(0);
    expect(
      await asAlice("delete from public.calendar_feeds where profile_id = $1 returning profile_id", [
        bob,
      ]),
    ).toHaveLength(0);

    // Only an admin can revoke someone else's feed (offboarding), and it's audited.
    await expect(
      asAlice("select portal.revoke_calendar_feed($1)", [bob]),
    ).rejects.toThrow(/only a super admin can revoke a calendar feed/);
    const [revoked] = await (await asUser(db, admin))<{ ok: boolean }>(
      "select portal.revoke_calendar_feed($1) as ok",
      [bob],
    );
    expect(revoked.ok).toBe(true);
    const { rows: left } = await db.query<{ profile_id: string }>(
      "select profile_id from public.calendar_feeds",
    );
    expect(left).toEqual([{ profile_id: alice }]);
    const { rows: audit } = await db.query<{ actor_id: string; target_id: string }>(
      "select actor_id, target_id from public.audit_log where action = 'calendar_feed.revoke'",
    );
    expect(audit).toEqual([{ actor_id: admin, target_id: bob }]);
  });

  it("only admins manage key dates and locations", async () => {
    const staff = await person("staff@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    const admin = await person("admin@kclc.test", "approved", "admin");

    const addDate = (q: Query) =>
      q("insert into public.key_dates (date, label, is_blackout) values ('2027-06-01', 'Retreat', true)");
    for (const who of [staff, leader]) {
      await expect(addDate(await asUser(db, who))).rejects.toThrow(
        /new row violates row-level security policy for table "key_dates"/,
      );
    }
    await addDate(await asUser(db, admin));

    const addLocation = (q: Query) =>
      q("insert into public.locations (name, bookable) values ('Fellowship hall', true)");
    await expect(addLocation(await asUser(db, leader))).rejects.toThrow(
      /new row violates row-level security policy for table "locations"/,
    );
    await addLocation(await asUser(db, admin));

    const asStaff = await asUser(db, staff);
    expect(await asStaff("select id from public.locations")).toHaveLength(4);
    expect(await asStaff("select id from public.key_dates")).toHaveLength(5);
  });
  it("a lead adding a weekly repeat or flipping all-day on a confirmed event resets it", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, lead, "lead");
    const asLead = await asUser(db, lead);
    const asLeader = await asUser(db, leader);
    const [row] = await propose(asLead, { ministryId: youth });
    const confirm = () =>
      asLeader("update public.events set status = 'confirmed' where id = $1", [row.id]);

    await confirm();
    await asLead(
      "update public.events set recurrence = 'weekly', recurrence_until = '2027-12-31' where id = $1",
      [row.id],
    );
    expect(await eventAs(row.id)).toMatchObject({ status: "proposed", approved_by: null });

    await confirm();
    await asLead("update public.events set recurrence_until = '2028-06-30' where id = $1", [row.id]);
    expect((await eventAs(row.id)).status).toBe("proposed");

    await confirm();
    await asLead("update public.events set recurrence = 'monthly' where id = $1", [row.id]);
    expect((await eventAs(row.id)).status).toBe("proposed");

    await confirm();
    await asLead("update public.events set all_day = true where id = $1", [row.id]);
    expect(await eventAs(row.id)).toMatchObject({ status: "proposed", approved_by: null });
  });

  it("a lead moving a confirmed event to another of their ministries resets it", async () => {
    const youth = await ministry("youth", "Youth");
    const worship = await ministry("worship", "Worship");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, lead, "lead");
    await join(worship, lead, "lead");
    const asLead = await asUser(db, lead);

    const [row] = await propose(asLead, { ministryId: youth });
    await (await asUser(db, leader))("update public.events set status = 'confirmed' where id = $1", [
      row.id,
    ]);
    await asLead("update public.events set ministry_id = $2 where id = $1", [row.id, worship]);
    expect(await eventAs(row.id)).toMatchObject({ status: "proposed", approved_by: null });
  });

  it("only leadership can make an event public", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, lead, "lead");
    const asLead = await asUser(db, lead);

    await expect(propose(asLead, { ministryId: youth, visibility: "public" })).rejects.toThrow(
      /only leadership can make an event public/,
    );
    const [row] = await propose(asLead, { ministryId: youth });
    await expect(
      asLead("update public.events set visibility = 'public' where id = $1", [row.id]),
    ).rejects.toThrow(/only leadership can make an event public/);

    const asLeader = await asUser(db, leader);
    await asLeader("update public.events set visibility = 'public' where id = $1", [row.id]);
    const [created] = await propose(asLeader, { ministryId: youth, visibility: "public" });
    const { rows } = await db.query<{ visibility: string }>(
      "select visibility::text from public.events where id in ($1, $2)",
      [row.id, created.id],
    );
    expect(rows).toEqual([{ visibility: "public" }, { visibility: "public" }]);

    // A lead may still edit a public event without changing its visibility.
    await asLead("update public.events set title = 'Open house' where id = $1", [row.id]);
  });

  it("a lead's unfiltered statements can't reach leadership-only events", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@kclc.test", "approved");
    const leader = await person("leader@kclc.test", "approved", "leadership");
    await join(youth, lead, "lead");

    const [hidden] = await propose(await asUser(db, leader), {
      ministryId: youth,
      title: "Lead review",
      visibility: "leadership",
    });
    const [open] = await propose(await asUser(db, lead), { ministryId: youth });

    // Bare statements: no WHERE or RETURNING, so only the update/delete
    // policies (not the select policy) decide which rows are touched.
    const asLead = await asUser(db, lead);
    await asLead("update public.events set visibility = 'staff'");
    const visibility = async (id: string) =>
      (
        await db.query<{ visibility: string }>(
          "select visibility::text from public.events where id = $1",
          [id],
        )
      ).rows.map((r) => r.visibility);
    expect(await visibility(hidden.id)).toEqual(["leadership"]);
    expect(await visibility(open.id)).toEqual(["staff"]);

    await asLead("delete from public.events");
    expect(await visibility(hidden.id)).toEqual(["leadership"]);
    expect(await visibility(open.id)).toEqual([]);
  });
});
