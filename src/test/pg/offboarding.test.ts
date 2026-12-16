import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PENDING_OFFBOARD_DB_MESSAGE } from "../../lib/portal/admin/schema";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

// Phase 2 Task 11 (migration 20261215000500): offboarding in one step.
// portal.offboard_person suspends, clears memberships, hands over future events
// and leaves one profile.offboard audit row a checklist screen can read back.

type ChurchRole = "super_admin" | "admin" | "leadership" | "staff" | "member";
type Status = "pending" | "approved" | "declined" | "suspended";

const FAR = "2999-01-01";
const OFFBOARD = "select portal.offboard_person($1, $2) as detail";

type Detail = {
  successor: string | null;
  memberships_removed: { ministry_id: string; role: string }[];
  ministries_without_lead: string[];
  events_reassigned: string[];
  events_unowned: string[];
  already_suspended: boolean;
};

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(
  email: string,
  opts: { status?: Status; role?: ChurchRole } = {},
): Promise<string> {
  const role = opts.role ?? "staff";
  const privileged = role === "super_admin" || role === "admin" || role === "leadership";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, opts.status ?? "approved", role, privileged ? FAR : null],
  );
  return rows[0].id;
}

async function ministry(slug: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $1) returning id",
    [slug],
  );
  return rows[0].id;
}

async function member(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3::ministry_role)",
    [ministryId, profileId, role],
  );
}

/** Seeds an event as the migration role. `startsIn` is an interval from now, e.g. '7 days' or '-7 days'. */
async function event(
  owner: string,
  ministryId: string | null,
  startsIn: string,
  opts: { recurrence?: "none" | "weekly"; until?: string | null; status?: "proposed" | "confirmed" } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.events (title, starts_at, ends_at, ministry_id, owner_id, created_by, recurrence, recurrence_until, status)
     values ('Event', now() + $1::interval, now() + $1::interval + interval '1 hour', $2, $3, $3,
             $4::event_recurrence, $5::date, $6::event_status)
     returning id`,
    [startsIn, ministryId, owner, opts.recurrence ?? "none", opts.until ?? null, opts.status ?? "confirmed"],
  );
  return rows[0].id;
}

async function ownerOf(eventId: string): Promise<string | null> {
  const { rows } = await db.query<{ owner_id: string | null }>("select owner_id from public.events where id = $1", [eventId]);
  return rows[0].owner_id;
}

async function offboard(admin: string, profile: string, successor: string | null = null): Promise<Detail> {
  const rows = await (await asUser(db, admin, { aal: "aal2" }))<{ detail: Detail }>(OFFBOARD, [profile, successor]);
  return rows[0].detail;
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

async function statusOf(id: string): Promise<string> {
  const { rows } = await db.query<{ status: string }>("select status::text as status from public.profiles where id = $1", [id]);
  return rows[0].status;
}

async function membershipCount(id: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    "select count(*)::int as n from public.ministry_members where profile_id = $1",
    [id],
  );
  return rows[0].n;
}

const sorted = (ids: string[]) => [...ids].sort();

async function count(sql: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(sql);
  return rows[0].n;
}

describe("who can offboard", () => {
  it("staff, leadership and an admin at aal1 cannot run offboard_person; an admin at aal2 can", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const leader = await person("l@kclc.test", { role: "leadership" });
    const staff = await person("s@kclc.test");
    const target = await person("t@kclc.test");

    expect(await sqlState((await asUser(db, staff, { aal: "aal2" }))(OFFBOARD, [target, null]))).toBe("42501");
    expect(await sqlState((await asUser(db, leader, { aal: "aal2" }))(OFFBOARD, [target, null]))).toBe("42501");
    expect(await sqlState((await asUser(db, admin))(OFFBOARD, [target, null]))).toBe("42501");
    expect(await sqlState((await asService(db))(OFFBOARD, [target, null]))).toBe("42501");
    expect(await sqlState((await asAnon(db))(OFFBOARD, [target, null]))).toBe("42501");
    expect(await statusOf(target)).toBe("approved");

    const detail = await offboard(admin, target);
    expect(detail.already_suspended).toBe(false);
    expect(await statusOf(target)).toBe("suspended");

    const { rows } = await db.query<{ role: string; can: boolean }>(
      `select r as role, has_function_privilege(r, 'portal.offboard_person(uuid, uuid)', 'execute') as can
       from unnest(array['anon', 'authenticated', 'service_role']) r`,
    );
    expect(rows).toEqual([
      { role: "anon", can: false },
      { role: "authenticated", can: true },
      { role: "service_role", can: true },
    ]);
  });

  it("an admin cannot offboard themselves; offboarding the last admin is refused", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });

    // The only admin trying to offboard themselves: refused, nothing changes.
    expect(await sqlState(offboard(admin, admin))).toBe("42501");
    expect(await statusOf(admin)).toBe("approved");

    // A second admin can be offboarded by the first; the caller stays the approved admin.
    const other = await person("b@kclc.test", { role: "super_admin" });
    await offboard(admin, other);
    expect(await statusOf(other)).toBe("suspended");
    expect(await sqlState(offboard(admin, admin))).toBe("42501");
    expect(await statusOf(admin)).toBe("approved");
  });
});

describe("pending applicants", () => {
  it("offboarding a pending applicant raises 42501 and changes nothing: they're declined, not offboarded", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const applicant = await person("p@kclc.test", { status: "pending" });
    const youth = await ministry("youth");
    await member(youth, applicant, "team");

    expect(await sqlState(offboard(admin, applicant))).toBe("42501");
    // offboard.ts matches this exact text to show its own copy, so the wording is pinned here.
    const error = await offboard(admin, applicant).then(() => null, (e: { message?: string }) => e);
    expect(error?.message).toBe(PENDING_OFFBOARD_DB_MESSAGE);
    expect(await statusOf(applicant)).toBe("pending");
    expect(await membershipCount(applicant)).toBe(1);
    expect(await count("select count(*)::int as n from public.audit_log where action = 'profile.offboard'")).toBe(0);
  });
});

describe("bad arguments", () => {
  it("a null or unknown p_profile raises 22023 for an admin at aal2, and a non-admin still gets 42501 first", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const staff = await person("s@kclc.test");
    const unknown = "00000000-0000-4000-8000-000000000000";
    const q = await asUser(db, admin, { aal: "aal2" });

    expect(await sqlState(q(OFFBOARD, [null, null]))).toBe("22023");
    expect(await sqlState(q(OFFBOARD, [unknown, null]))).toBe("22023");
    expect(await count("select count(*)::int as n from public.audit_log where action = 'profile.offboard'")).toBe(0);

    // The admin and aal2 check comes first, so nobody else can probe which ids exist.
    for (const caller of [await asUser(db, staff, { aal: "aal2" }), await asUser(db, admin)]) {
      expect(await sqlState(caller(OFFBOARD, [null, null]))).toBe("42501");
      expect(await sqlState(caller(OFFBOARD, [unknown, null]))).toBe("42501");
    }
  });
});

describe("what offboarding does", () => {
  it("offboard suspends, removes every membership and audits each removal plus one profile.offboard row", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const target = await person("t@kclc.test");
    const m1 = await ministry("worship");
    const m2 = await ministry("youth");
    await member(m1, target, "lead");
    await member(m2, target, "team");
    await db.query("delete from public.audit_log");

    const detail = await offboard(admin, target);

    expect(await statusOf(target)).toBe("suspended");
    expect(await membershipCount(target)).toBe(0);
    expect(detail.successor).toBeNull();
    expect(detail.already_suspended).toBe(false);
    expect(
      [...detail.memberships_removed].sort((a, b) => a.ministry_id.localeCompare(b.ministry_id)),
    ).toEqual(
      [
        { ministry_id: m1, role: "lead" },
        { ministry_id: m2, role: "team" },
      ].sort((a, b) => a.ministry_id.localeCompare(b.ministry_id)),
    );

    const { rows } = await db.query<{ actor_id: string; action: string; target_id: string; detail: unknown }>(
      "select actor_id, action, target_id, detail from public.audit_log order by id",
    );
    expect(rows.map((r) => r.action)).toEqual([
      "profile.status",
      "ministry_member.removed",
      "ministry_member.removed",
      "profile.offboard",
    ]);
    expect(rows.every((r) => r.actor_id === admin && r.target_id === target)).toBe(true);
    expect(rows[3].detail).toEqual(detail);
  });

  it("a ministry whose only lead was offboarded is listed in ministries_without_lead", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const target = await person("t@kclc.test");
    const coLead = await person("c@kclc.test");
    const soleLed = await ministry("worship");
    const sharedLead = await ministry("youth");
    const teamOnly = await ministry("media");
    await member(soleLed, target, "lead");
    await member(sharedLead, target, "lead");
    await member(sharedLead, coLead, "lead");
    await member(teamOnly, target, "team");

    const detail = await offboard(admin, target);
    expect(detail.ministries_without_lead).toEqual([soleLed]);
  });

  it("future events move to an eligible successor; past events keep the original owner", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const target = await person("t@kclc.test");
    const successor = await person("n@kclc.test");
    const m1 = await ministry("worship");
    await member(m1, target, "lead");
    await member(m1, successor, "team");

    const future = await event(target, m1, "7 days", { status: "proposed" });
    const past = await event(target, m1, "-7 days");
    const liveSeries = await event(target, m1, "-60 days", { recurrence: "weekly" });
    const endedSeries = await event(target, m1, "-60 days", { recurrence: "weekly", until: "2020-01-01" });
    await db.query("delete from public.audit_log");

    const detail = await offboard(admin, target, successor);

    // The successor check swaps the session claims; every row this run wrote still names the admin.
    const { rows: audit } = await db.query<{ actor_id: string | null; action: string }>(
      "select actor_id, action from public.audit_log order by id",
    );
    expect(audit.map((r) => r.action)).toEqual(["profile.status", "ministry_member.removed", "profile.offboard"]);
    expect(audit.every((r) => r.actor_id === admin)).toBe(true);

    expect(await ownerOf(future)).toBe(successor);
    expect(await ownerOf(liveSeries)).toBe(successor);
    expect(await ownerOf(past)).toBe(target);
    expect(await ownerOf(endedSeries)).toBe(target);
    expect(detail.successor).toBe(successor);
    expect(sorted(detail.events_reassigned)).toEqual(sorted([future, liveSeries]));
    expect(detail.events_unowned).toEqual([]);

    // Proposed events stay proposed, so leadership's approval queue is unchanged.
    const { rows } = await db.query<{ status: string }>("select status::text as status from public.events where id = $1", [future]);
    expect(rows[0].status).toBe("proposed");
  });

  it("with no successor, or an ineligible one, future events end up with no owner and are listed in events_unowned", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const m1 = await ministry("worship");
    const m2 = await ministry("youth");

    // No successor.
    const first = await person("t1@kclc.test");
    const lone = await event(first, m1, "7 days");
    const none = await offboard(admin, first);
    expect(await ownerOf(lone)).toBeNull();
    expect(none.events_unowned).toEqual([lone]);
    expect(none.events_reassigned).toEqual([]);

    // A staff successor in m1 only: m1 moves, m2 and church-wide go to nobody.
    const second = await person("t2@kclc.test");
    const staffSuccessor = await person("s@kclc.test");
    await member(m1, staffSuccessor, "team");
    const inM1 = await event(second, m1, "7 days");
    const inM2 = await event(second, m2, "7 days");
    const churchWide = await event(second, null, "7 days");
    const mixed = await offboard(admin, second, staffSuccessor);
    expect(await ownerOf(inM1)).toBe(staffSuccessor);
    expect(await ownerOf(inM2)).toBeNull();
    expect(await ownerOf(churchWide)).toBeNull();
    expect(mixed.events_reassigned).toEqual([inM1]);
    expect(sorted(mixed.events_unowned)).toEqual(sorted([inM2, churchWide]));

    // Leadership takes anything; a suspended leader takes nothing.
    const third = await person("t3@kclc.test");
    const leader = await person("l@kclc.test", { role: "leadership" });
    const gone = await person("g@kclc.test", { role: "leadership", status: "suspended" });
    const lead1 = await event(third, m2, "7 days");
    const lead2 = await event(third, null, "7 days");
    const byLeader = await offboard(admin, third, leader);
    expect(sorted(byLeader.events_reassigned)).toEqual(sorted([lead1, lead2]));
    expect(await ownerOf(lead2)).toBe(leader);

    const fourth = await person("t4@kclc.test");
    const orphan = await event(fourth, null, "7 days");
    const bySuspended = await offboard(admin, fourth, gone);
    expect(await ownerOf(orphan)).toBeNull();
    expect(bySuspended.events_unowned).toEqual([orphan]);
    expect(bySuspended.successor).toBeNull();
    expect(mixed.successor).toBe(staffSuccessor);
  });

  it("an ineligible successor (pending or suspended) is not named and gets nothing", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const m1 = await ministry("worship");
    for (const status of ["pending", "suspended"] as const) {
      const target = await person(`t-${status}@kclc.test`);
      const successor = await person(`n-${status}@kclc.test`, { role: "leadership", status });
      await member(m1, successor, "lead");
      const future = await event(target, m1, "7 days");

      const detail = await offboard(admin, target, successor);
      expect(detail.successor).toBeNull();
      expect(detail.events_reassigned).toEqual([]);
      expect(detail.events_unowned).toEqual([future]);
      expect(await ownerOf(future)).toBeNull();
    }
  });

  it("a successor equal to the person being offboarded is not named and gets nothing", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const target = await person("t@kclc.test", { role: "leadership" });
    const future = await event(target, null, "7 days");

    const detail = await offboard(admin, target, target);
    expect(detail.successor).toBeNull();
    expect(detail.events_unowned).toEqual([future]);
    expect(await ownerOf(future)).toBeNull();
    expect(await statusOf(target)).toBe("suspended");
  });

  it("posts, threads, files and plan stamps still name the offboarded person", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const target = await person("t@kclc.test");
    const m1 = await ministry("worship");

    await db.query("insert into public.posts (ministry_id, author_id, title) values ($1, $2, 'Post')", [m1, target]);
    await db.query(
      "insert into public.forum_threads (category, title, body, author_id) values ('general', 'T', 'B', $1)",
      [target],
    );
    const { rows: folders } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('F', $1, 'ministry') returning id",
      [m1],
    );
    await db.query(
      "insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by) values ($1, $2, 'a.pdf', 10, 'application/pdf', $3)",
      [folders[0].id, `${folders[0].id}/a.pdf`, target],
    );
    await db.query("update public.ministry_plans set updated_by = $2 where ministry_id = $1", [m1, target]);

    await offboard(admin, target);

    const { rows } = await db.query<{ posts: number; threads: number; files: number; plans: number }>(
      `select (select count(*)::int from public.posts where author_id = $1) as posts,
              (select count(*)::int from public.forum_threads where author_id = $1) as threads,
              (select count(*)::int from public.files where uploaded_by = $1) as files,
              (select count(*)::int from public.ministry_plans where updated_by = $1) as plans`,
      [target],
    );
    expect(rows[0]).toEqual({ posts: 1, threads: 1, files: 1, plans: 1 });
  });

  it("running it twice is safe: the second run changes nothing else and reports already_suspended", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const target = await person("t@kclc.test");
    const successor = await person("l@kclc.test", { role: "leadership" });
    const m1 = await ministry("worship");
    await member(m1, target, "lead");
    const future = await event(target, m1, "7 days");

    await offboard(admin, target, successor);
    await db.query("delete from public.audit_log");
    const again = await offboard(admin, target, successor);

    expect(again).toEqual({
      successor: null,
      memberships_removed: [],
      ministries_without_lead: [],
      events_reassigned: [],
      events_unowned: [],
      already_suspended: true,
    });
    expect(await ownerOf(future)).toBe(successor);
    const { rows } = await db.query<{ action: string }>("select action from public.audit_log order by id");
    expect(rows.map((r) => r.action)).toEqual(["profile.offboard"]);
  });

  it("reinstating (status back to approved, as an admin) restores status only: memberships stay empty and events stay with the successor", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const target = await person("t@kclc.test");
    const successor = await person("l@kclc.test", { role: "leadership" });
    const m1 = await ministry("worship");
    await member(m1, target, "team");
    const future = await event(target, m1, "7 days");

    await offboard(admin, target, successor);
    const rows = await (await asUser(db, admin, { aal: "aal2" }))(
      "update public.profiles set status = 'approved' where id = $1 returning id",
      [target],
    );
    expect(rows).toHaveLength(1);

    expect(await statusOf(target)).toBe("approved");
    expect(await membershipCount(target)).toBe(0);
    expect(await ownerOf(future)).toBe(successor);
  });
});

describe("no purge", () => {
  // Offboarding never purges. The one exception is the 24-month retention job
  // (migration 20261222000400), which deletes long-suspended or declined people.
  it("no function in the portal schema but the retention job deletes from public.profiles or auth.users", async () => {
    const { rows } = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'portal'
         and (p.prosrc ilike '%delete from public.profiles%' or p.prosrc ilike '%delete from auth.users%')`,
    );
    expect(rows).toEqual([{ proname: "prune_stale_records" }]);
  });
});
