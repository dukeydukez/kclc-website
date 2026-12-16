import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applyMigrationsFrom, asService, asUser, createTestDb } from "./db";

// Final fix wave (migration 0800): null two-step dates, gated helpers, event
// owner and blackout rules, name audit, narrowed profile columns, upload limit.

type ChurchRole = "super_admin" | "admin" | "leadership" | "staff" | "member";
type Status = "pending" | "approved" | "declined" | "suspended";

const FINAL = "20261214000800_portal_final_hardening.sql";
const FAR = "2999-01-01";

let db: PGlite;

afterEach(async () => {
  await db?.close();
});

async function person(
  email: string,
  opts: { status?: Status; role?: ChurchRole; mfaFrom?: string | null } = {},
): Promise<string> {
  const role = opts.role ?? "staff";
  const privileged = role === "super_admin" || role === "admin" || role === "leadership";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, opts.status ?? "approved", role, opts.mfaFrom === undefined ? (privileged ? FAR : null) : opts.mfaFrom],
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

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)", [
    ministryId,
    profileId,
    role,
  ]);
}

async function scalar<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ v: T }>(sql, params);
  return rows[0].v;
}

describe("two-step date for admin and leadership (S2)", () => {
  // These build the database inside the test (one of them in two steps), so
  // they get more than vitest's 5 s default; it flaked under a full parallel run.
  const BUILD_TIMEOUT = 20_000;

  it("backfills a privileged row with no date to today, so it must be at aal2", async () => {
    db = await createTestDb({ before: FINAL });
    const admin = await person("admin@kclc.test", { role: "admin", mfaFrom: null });
    const before = await (await asUser(db, admin))("select portal.mfa_satisfied() as ok");
    expect(before[0]).toEqual({ ok: true });

    await applyMigrationsFrom(db, FINAL);

    const today = await scalar<string>("select ((now() at time zone 'America/Toronto')::date)::text as v");
    expect(await scalar<string>("select mfa_required_from::text as v from public.profiles where id = $1", [admin])).toBe(today);
    expect((await (await asUser(db, admin))("select portal.mfa_satisfied() as ok"))[0]).toEqual({ ok: false });
    expect((await (await asUser(db, admin, { aal: "aal2" }))("select portal.mfa_satisfied() as ok"))[0]).toEqual({ ok: true });
  }, BUILD_TIMEOUT);

  it("refuses an admin or leadership row with no date from every writer, the service role included", async () => {
    db = await createTestDb();
    const staff = await person("s@kclc.test");
    await expect(
      db.query("update public.profiles set church_role = 'admin', mfa_required_from = null where id = $1", [staff]),
    ).rejects.toThrow(/check constraint/);
    const svc = await asService(db);
    await expect(
      svc("update public.profiles set church_role = 'leadership', mfa_required_from = null where id = $1", [staff]),
    ).rejects.toThrow(/check constraint/);
    // Staff may still have no date (the member role is retired, migration 20261222000300).
    await db.query("update public.profiles set church_role = 'staff', mfa_required_from = null where id = $1", [staff]);
  }, BUILD_TIMEOUT);
});

describe("helpers gated on approval (S4)", () => {
  beforeEach(async () => {
    db = await createTestDb();
  });

  it("blackout_label tells a pending person nothing and an approved person the label", async () => {
    const pending = await person("p@kclc.test", { status: "pending" });
    const staff = await person("s@kclc.test");
    const sql = "select portal.blackout_label('2027-01-31 10:00-05', '2027-01-31 11:00-05') as label";
    expect((await (await asUser(db, pending))(sql))[0]).toEqual({ label: null });
    expect((await (await asUser(db, staff))(sql))[0]).toEqual({ label: "All-staff meeting (proposed)" });
  });

  it("file_row_exists answers false to a pending person and true to an approved one", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const pending = await person("p@kclc.test", { status: "pending" });
    const folder = await scalar<string>("select id as v from public.folders order by sort_order limit 1");
    const path = `${folder}/00000000-0000-0000-0000-000000000000-x.pdf`;
    await db.query(
      "insert into public.files (folder_id, name, storage_path, mime, size_bytes, uploaded_by) values ($1, 'x.pdf', $2, 'application/pdf', 10, $3)",
      [folder, path, admin],
    );
    const sql = "select portal.file_row_exists($1) as found";
    expect((await (await asUser(db, pending))(sql, [path]))[0]).toEqual({ found: false });
    expect((await (await asUser(db, admin))(sql, [path]))[0]).toEqual({ found: true });
  });
});

const INSERT_EVENT = `insert into public.events (title, starts_at, ends_at, ministry_id, owner_id, recurrence, recurrence_until)
  values ('Youth night', $1, $2, $3, $4, $5::event_recurrence, $6::date) returning id, owner_id`;

describe("event owner and editor rules (S5)", () => {
  let youth: string;
  let lead: string;
  let member: string;
  let other: string;

  beforeEach(async () => {
    db = await createTestDb();
    youth = await ministry("youth");
    lead = await person("lead@kclc.test");
    member = await person("member@kclc.test");
    other = await person("other@kclc.test");
    await join(youth, lead, "lead");
    await join(youth, member, "team");
  });

  async function proposeAs(who: string, owner: string | null): Promise<{ id: string; owner_id: string }> {
    const rows = await (await asUser(db, who))<{ id: string; owner_id: string }>(INSERT_EVENT, [
      "2027-02-12 19:00-05",
      "2027-02-12 21:00-05",
      youth,
      owner,
      "none",
      null,
    ]);
    return rows[0];
  }

  it("makes a team member the owner of what they propose, whatever owner they send", async () => {
    const row = await proposeAs(member, other);
    expect(row.owner_id).toBe(member);
  });

  it("refuses a team member's owner change and allows the ministry lead's", async () => {
    const { id } = await proposeAs(member, null);
    await expect(
      (await asUser(db, member))("update public.events set owner_id = $2 where id = $1", [id, other]),
    ).rejects.toThrow(/owner/);
    const done = await (await asUser(db, lead))<{ owner_id: string }>(
      "update public.events set owner_id = $2 where id = $1 returning owner_id",
      [id, other],
    );
    expect(done).toEqual([{ owner_id: other }]);
  });

  it("drops a creator's edit rights once they leave the ministry", async () => {
    const { id } = await proposeAs(member, null);
    await db.query("delete from public.ministry_members where ministry_id = $1 and profile_id = $2", [youth, member]);
    const changed = await (await asUser(db, member))("update public.events set title = 'Mine now' where id = $1 returning id", [id]);
    expect(changed).toEqual([]);
  });
});

describe("blackouts across a whole series (S6)", () => {
  let youth: string;
  let member: string;

  beforeEach(async () => {
    db = await createTestDb();
    youth = await ministry("youth");
    member = await person("member@kclc.test");
    await join(youth, member, "team");
  });

  async function insert(starts: string, ends: string, recurrence: string, until: string | null) {
    return (await asUser(db, member))<{ id: string }>(INSERT_EVENT, [starts, ends, youth, null, recurrence, until]);
  }

  it("refuses changing an event to weekly when a later week lands on a blackout", async () => {
    const [{ id }] = await insert("2027-01-24 19:00-05", "2027-01-24 21:00-05", "none", null);
    await expect(
      (await asUser(db, member))(
        "update public.events set recurrence = 'weekly', recurrence_until = '2027-03-01' where id = $1",
        [id],
      ),
    ).rejects.toThrow(/reserved/);
  });

  it("refuses a weekly series with no end date that reaches a blackout", async () => {
    await expect(insert("2027-01-03 19:00-05", "2027-01-03 21:00-05", "weekly", null)).rejects.toThrow(/reserved/);
  });

  it("refuses extending a series' end date over a blackout", async () => {
    const [{ id }] = await insert("2027-01-03 19:00-05", "2027-01-03 21:00-05", "weekly", "2027-01-30");
    await expect(
      (await asUser(db, member))("update public.events set recurrence_until = '2027-02-07' where id = $1", [id]),
    ).rejects.toThrow(/reserved/);
  });

  it("allows a weekly series that ends before the blackout", async () => {
    expect(await insert("2027-01-03 19:00-05", "2027-01-03 21:00-05", "weekly", "2027-01-30")).toHaveLength(1);
  });

  it("refuses a monthly series that lands on a blackout", async () => {
    await expect(insert("2027-03-25 19:00-04", "2027-03-25 21:00-04", "monthly", "2027-05-01")).rejects.toThrow(
      /reserved/,
    );
  });

  it("stops checking two years after the first occurrence", async () => {
    // Sundays from December 1, 2024: January 31, 2027 is more than two years out.
    expect(await insert("2024-12-01 19:00-05", "2024-12-01 21:00-05", "weekly", null)).toHaveLength(1);
  });
});

describe("name changes are audited (S7)", () => {
  it("logs a self-rename with the old and new names", async () => {
    db = await createTestDb();
    const staff = await person("s@kclc.test");
    await db.query("delete from public.audit_log");
    await (await asUser(db, staff))("update public.profiles set full_name = 'Pastor Admin' where id = $1", [staff]);
    const { rows } = await db.query("select actor_id, action, target_id, detail from public.audit_log");
    expect(rows).toEqual([
      { actor_id: staff, action: "profile.full_name", target_id: staff, detail: { from: "s", to: "Pastor Admin" } },
    ]);
  });
});

describe("profile columns other people can read (S8)", () => {
  beforeEach(async () => {
    db = await createTestDb();
  });

  it("refuses the security and housekeeping columns, even on the caller's own row", async () => {
    const staff = await person("s@kclc.test");
    const q = await asUser(db, staff);
    for (const column of [
      "mfa_required_from",
      "email_confirmed",
      "email_announcements",
      "keep_signed_in_default",
      "requested_ministries",
      "approved_by",
      "approved_at",
      "created_at",
    ]) {
      await expect(q(`select ${column} from public.profiles where id = $1`, [staff])).rejects.toThrow(/permission denied/);
    }
  });

  it("still serves the directory columns", async () => {
    const staff = await person("s@kclc.test");
    await person("t@kclc.test");
    const rows = await (await asUser(db, staff))(
      "select id, full_name, role_title, status, church_role, directory_show_email, directory_show_phone from public.profiles",
    );
    expect(rows).toHaveLength(2);
  });

  it("my_access returns the caller's own email preference", async () => {
    const staff = await person("s@kclc.test");
    const rows = await (await asUser(db, staff))("select status::text, email_announcements from portal.my_access()");
    expect(rows).toEqual([{ status: "approved", email_announcements: true }]);
  });

  it("admin_profile_facts serves the admin and nobody else", async () => {
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const staff = await person("s@kclc.test");
    const sql = "select id, mfa_required_from::text as d from portal.admin_profile_facts($1)";
    expect(await (await asUser(db, admin))(sql, [staff])).toEqual([{ id: staff, d: null }]);
    expect(await (await asUser(db, admin))("select id from portal.admin_profile_facts()")).toHaveLength(2);
    expect(await (await asUser(db, staff))(sql, [staff])).toEqual([]);
  });
});

describe("upload limit (S9)", () => {
  beforeEach(async () => {
    db = await createTestDb();
  });

  it("allows 50 uploads an hour per person, then refuses", async () => {
    const staff = await person("s@kclc.test");
    const q = await asUser(db, staff);
    for (let i = 0; i < 50; i++) {
      expect((await q("select portal.record_upload() as ok"))[0]).toEqual({ ok: true });
    }
    expect((await q("select portal.record_upload() as ok"))[0]).toEqual({ ok: false });
    // Someone else still has their own allowance.
    const other = await person("t@kclc.test");
    expect((await (await asUser(db, other))("select portal.record_upload() as ok"))[0]).toEqual({ ok: true });
  });

  it("refuses a pending person and an older window doesn't count", async () => {
    const pending = await person("p@kclc.test", { status: "pending" });
    expect((await (await asUser(db, pending))("select portal.record_upload() as ok"))[0]).toEqual({ ok: false });

    const staff = await person("s@kclc.test");
    await db.query(
      "insert into portal.upload_log (uploader_id, uploaded_at) select $1, now() - interval '2 hours' from generate_series(1, 60)",
      [staff],
    );
    expect((await (await asUser(db, staff))("select portal.record_upload() as ok"))[0]).toEqual({ ok: true });
  });
});
