import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb } from "./db";

// Migration 20261223000100: staff birthdays and preferred names. Month and day
// are readable by approved staff; the year only through my_details() (own
// row), birth_years() and admin_profile_facts() (super admins). Writes go
// through portal.set_my_details; suspension or decline clears all five fields.

type Role = "super_admin" | "admin" | "leadership" | "staff";
type Status = "pending" | "approved" | "declined" | "suspended";

const FIVE = ["preferred_name", "birthday_month", "birthday_day", "birth_year", "details_answered_at"] as const;
const SET = "select portal.set_my_details($1, $2, $3, $4)";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, opts: { status?: Status; role?: Role } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const privileged = role !== "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, opts.status ?? "approved", role, privileged ? "2999-01-01" : null],
  );
  return rows[0].id;
}

/** Seeds the five fields as the migration role (bypasses the guard, not the constraints). */
async function seed(
  id: string,
  v: { name?: string | null; month?: number | null; day?: number | null; year?: number | null; answered?: boolean },
): Promise<void> {
  await db.query(
    `update public.profiles
        set preferred_name = $2, birthday_month = $3, birthday_day = $4, birth_year = $5,
            details_answered_at = case when $6 then now() end
      where id = $1`,
    [id, v.name ?? null, v.month ?? null, v.day ?? null, v.year ?? null, v.answered ?? true],
  );
}

async function fields(id: string): Promise<Record<string, unknown>> {
  const { rows } = await db.query<Record<string, unknown>>(
    `select ${FIVE.join(", ")} from public.profiles where id = $1`,
    [id],
  );
  return rows[0];
}

const ALL_NULL = Object.fromEntries(FIVE.map((c) => [c, null]));

async function torontoYear(): Promise<number> {
  const { rows } = await db.query<{ y: number }>(
    "select extract(year from (now() at time zone 'America/Toronto'))::int as y",
  );
  return rows[0].y;
}

describe("reads", () => {
  it("approved staff read another approved person's preferred name, month and day", async () => {
    const reader = await person("reader@example.com");
    const other = await person("other@example.com");
    await seed(other, { name: "Sis. Monique", month: 3, day: 4, year: 1980 });

    const q = await asUser(db, reader);
    const rows = await q("select preferred_name, birthday_month, birthday_day from public.profiles where id = $1", [other]);
    expect(rows).toEqual([{ preferred_name: "Sis. Monique", birthday_month: 3, birthday_day: 4 }]);
  });

  it("staff selecting birth_year is refused with 42501", async () => {
    const reader = await person("reader@example.com");
    const q = await asUser(db, reader);
    await expect(q("select birth_year from public.profiles")).rejects.toMatchObject({ code: "42501" });
    await expect(q("select details_answered_at from public.profiles")).rejects.toMatchObject({ code: "42501" });
  });

  it("birth_years returns no rows for staff, leadership and a content admin at aal2", async () => {
    const other = await person("other@example.com");
    await seed(other, { month: 3, day: 4, year: 1980 });
    for (const role of ["staff", "leadership", "admin"] as const) {
      const id = await person(`${role}@example.com`, { role });
      const q = await asUser(db, id, { aal: "aal2" });
      expect(await q("select * from portal.birth_years()")).toEqual([]);
    }
  });

  it("birth_years returns approved people's years for a super admin at aal2, never suspended people", async () => {
    const sup = await person("sup@example.com", { role: "super_admin" });
    const other = await person("other@example.com");
    const none = await person("none@example.com");
    const gone = await person("gone@example.com", { status: "suspended" });
    await seed(other, { month: 3, day: 4, year: 1980 });
    await seed(none, { month: 5, day: 6 });
    await seed(gone, { month: 7, day: 8, year: 1970 });

    const q = await asUser(db, sup, { aal: "aal2" });
    expect(await q("select profile_id, birth_year from portal.birth_years()")).toEqual([
      { profile_id: other, birth_year: 1980 },
    ]);
  });

  it("admin_profile_facts returns birthday, year, preferred name and details_answered_at to a super admin only", async () => {
    const sup = await person("sup@example.com", { role: "super_admin" });
    const admin = await person("admin@example.com", { role: "admin" });
    const other = await person("other@example.com");
    await seed(other, { name: "Deacon Ray", month: 2, day: 29, year: 2000 });

    const s = await asUser(db, sup, { aal: "aal2" });
    const rows = await s<Record<string, unknown>>(
      "select preferred_name, birthday_month, birthday_day, birth_year, details_answered_at is not null as answered from portal.admin_profile_facts($1)",
      [other],
    );
    expect(rows).toEqual([
      { preferred_name: "Deacon Ray", birthday_month: 2, birthday_day: 29, birth_year: 2000, answered: true },
    ]);

    const a = await asUser(db, admin, { aal: "aal2" });
    expect(await a("select * from portal.admin_profile_facts($1)", [other])).toEqual([]);
  });

  it("my_details returns only the caller's own row", async () => {
    const me = await person("me@example.com");
    const other = await person("other@example.com");
    await seed(me, { name: "Bro. Sam", month: 1, day: 2, year: 1990 });
    await seed(other, { name: "Sis. Ann", month: 3, day: 4, year: 1980 });

    const q = await asUser(db, me);
    const rows = await q<Record<string, unknown>>(
      "select preferred_name, birthday_month, birthday_day, birth_year, details_answered_at is not null as answered from portal.my_details()",
    );
    expect(rows).toEqual([{ preferred_name: "Bro. Sam", birthday_month: 1, birthday_day: 2, birth_year: 1990, answered: true }]);
  });

  it("my_details returns zero rows to an aal1 admin with two-step due and to a pending person", async () => {
    const admin = await person("admin@example.com", { role: "admin" });
    const pending = await person("pending@example.com", { status: "pending" });
    await db.query("update public.profiles set mfa_required_from = '2000-01-01' where id = $1", [admin]);
    await seed(admin, { name: "Bro. Sam", month: 1, day: 2, year: 1990 });
    await seed(pending, { month: 3, day: 4, year: 1980 });

    const a = await asUser(db, admin, { aal: "aal1" });
    expect(await a("select * from portal.my_details()")).toEqual([]);
    const p = await asUser(db, pending);
    expect(await p("select * from portal.my_details()")).toEqual([]);
  });
});

describe("constraints and direct writes", () => {
  it.each([
    ["preferred_name", "'Pastor John'"],
    ["birthday_month", "3"],
    ["birthday_day", "4"],
    ["birth_year", "1980"],
    ["details_answered_at", "now()"],
  ])("direct update of %s by authenticated raises 42501", async (column, value) => {
    const me = await person("me@example.com");
    await seed(me, { month: 1, day: 1, answered: false });
    const q = await asUser(db, me);
    await expect(q(`update public.profiles set ${column} = ${value} where id = $1`, [me])).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("a super admin's direct update of someone else's birthday raises 42501", async () => {
    const sup = await person("sup@example.com", { role: "super_admin" });
    const other = await person("other@example.com");
    const q = await asUser(db, sup, { aal: "aal2" });
    await expect(
      q("update public.profiles set birthday_month = 3, birthday_day = 4 where id = $1", [other]),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("the migration role inserting Feb 30, or Feb 29 with 2023, raises 23514; Feb 29 with 2000 succeeds", async () => {
    const me = await person("me@example.com");
    await expect(seed(me, { month: 2, day: 30 })).rejects.toMatchObject({ code: "23514" });
    await expect(seed(me, { month: 2, day: 29, year: 2023 })).rejects.toMatchObject({ code: "23514" });
    await expect(seed(me, { month: 3 })).rejects.toMatchObject({ code: "23514" });
    await expect(seed(me, { year: 1980 })).rejects.toMatchObject({ code: "23514" });
    await expect(seed(me, { name: "" })).rejects.toMatchObject({ code: "23514" });
    await seed(me, { month: 2, day: 29, year: 2000 });
    expect(await fields(me)).toMatchObject({ birthday_month: 2, birthday_day: 29, birth_year: 2000 });
  });
});

describe("set_my_details", () => {
  it("shares month and day, stamps details_answered_at, and my_access returns it", async () => {
    const me = await person("me@example.com");
    const q = await asUser(db, me);
    const before = await q<{ details_answered_at: string | null }>("select details_answered_at from portal.my_access()");
    expect(before).toEqual([{ details_answered_at: null }]);

    await q(SET, ["  Sis. Monique  ", 3, 4, null]);
    expect(await fields(me)).toMatchObject({ preferred_name: "Sis. Monique", birthday_month: 3, birthday_day: 4, birth_year: null });
    const after = await q<{ details_answered_at: string | null }>("select details_answered_at from portal.my_access()");
    expect(after[0].details_answered_at).not.toBeNull();
  });

  it("with nulls (rather not share) clears an earlier birthday and stamps details_answered_at", async () => {
    const me = await person("me@example.com");
    await seed(me, { name: "Bro. Sam", month: 1, day: 2, year: 1990, answered: false });
    const q = await asUser(db, me);
    await q(SET, ["   ", null, null, null]);
    const f = await fields(me);
    expect(f).toMatchObject({ preferred_name: null, birthday_month: null, birthday_day: null, birth_year: null });
    expect(f.details_answered_at).not.toBeNull();
  });

  it("refuses pending and suspended callers with 42501", async () => {
    for (const status of ["pending", "suspended"] as const) {
      const id = await person(`${status}@example.com`, { status });
      const q = await asUser(db, id);
      await expect(q(SET, [null, 3, 4, null])).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("refuses an admin whose two-step is due and who is at aal1 with 42501", async () => {
    const admin = await person("admin@example.com", { role: "admin" });
    await db.query("update public.profiles set mfa_required_from = '2000-01-01' where id = $1", [admin]);
    const q = await asUser(db, admin, { aal: "aal1" });
    await expect(q(SET, [null, 3, 4, null])).rejects.toMatchObject({ code: "42501" });
  });

  it("refuses Feb 30, month 13, a month without a day, Feb 29 with 2023, a year after this Toronto year and 1899 with 22023", async () => {
    const me = await person("me@example.com");
    const q = await asUser(db, me);
    const next = (await torontoYear()) + 1;
    const bad: [number | null, number | null, number | null][] = [
      [2, 30, null],
      [13, 1, null],
      [0, 1, null],
      [4, 31, null],
      [3, null, null],
      [null, 3, null],
      [2, 29, 2023],
      [3, 4, next],
      [3, 4, 1899],
      [null, null, 1980],
    ];
    for (const [m, d, y] of bad) {
      await expect(q(SET, [null, m, d, y])).rejects.toMatchObject({ code: "22023" });
    }
    await q(SET, [null, 2, 29, 2000]);
    expect(await fields(me)).toMatchObject({ birthday_month: 2, birthday_day: 29, birth_year: 2000 });
    await q(SET, [null, 3, 4, next - 1]);
    expect(await fields(me)).toMatchObject({ birth_year: next - 1 });
  });

  it('refuses a 61-character name, U+0007, U+202E and U+200B with 22023, and accepts "Sis. Monique"', async () => {
    const me = await person("me@example.com");
    const q = await asUser(db, me);
    for (const name of ["a".repeat(61), "Sis\u0007", "Sis\u202eRay", "Sis\u200bRay", "Sis\tRay", "Sis\ufeff"]) {
      await expect(q(SET, [name, null, null, null])).rejects.toMatchObject({ code: "22023" });
    }
    await q(SET, ["a".repeat(60), null, null, null]);
    await q(SET, ["Sis. Monique", null, null, null]);
    expect(await fields(me)).toMatchObject({ preferred_name: "Sis. Monique" });
  });

  it("refuses U+0085, U+2028 and U+2029 with 22023", async () => {
    const me = await person("me@example.com");
    const q = await asUser(db, me);
    for (const name of ["Sis\u0085Ray", "Sis\u2028Ray", "Sis\u2029Ray", "Sis\u0080"]) {
      await expect(q(SET, [name, null, null, null])).rejects.toMatchObject({ code: "22023" });
    }
  });

  it("stores a name of only Unicode spaces as null and trims them from the ends", async () => {
    const me = await person("me@example.com");
    const q = await asUser(db, me);
    await q(SET, ["\u00a0\u00a0", null, null, null]);
    expect(await fields(me)).toMatchObject({ preferred_name: null });
    await q(SET, ["\u2003\u202fSis. Ray\u3000\u205f\u00a0", null, null, null]);
    expect(await fields(me)).toMatchObject({ preferred_name: "Sis. Ray" });
  });

  it("guard: accepts an accented name", async () => {
    const me = await person("me@example.com");
    const q = await asUser(db, me);
    await q(SET, ["Zo\u00eb", null, null, null]);
    expect(await fields(me)).toMatchObject({ preferred_name: "Zo\u00eb" });
  });

  it("writes one profile.details audit row with no name or date in detail", async () => {
    const me = await person("me@example.com");
    await db.query("delete from public.audit_log");
    const q = await asUser(db, me);
    await q(SET, ["Sis. Monique", 3, 4, 1980]);

    const { rows } = await db.query<{ actor_id: string; target_type: string; target_id: string; detail: unknown }>(
      "select actor_id, target_type, target_id, detail from public.audit_log where action = 'profile.details'",
    );
    expect(rows).toEqual([
      {
        actor_id: me,
        target_type: "profile",
        target_id: me,
        detail: { first_answer: true, preferred_name_changed: true, birthday: "shared", year: "shared" },
      },
    ]);

    await q(SET, ["Sis. Monique", null, null, null]);
    const second = await db.query<{ detail: unknown }>(
      "select detail from public.audit_log where action = 'profile.details' order by id desc limit 1",
    );
    expect(second.rows[0].detail).toEqual({
      first_answer: false,
      preferred_name_changed: false,
      birthday: "not_shared",
      year: "not_shared",
    });
  });
});

describe("clearing and feed opt-in", () => {
  it("suspending a person through offboard_person clears all five columns", async () => {
    const sup = await person("sup@example.com", { role: "super_admin" });
    const other = await person("other@example.com");
    await seed(other, { name: "Sis. Ann", month: 3, day: 4, year: 1980 });

    const q = await asUser(db, sup, { aal: "aal2" });
    await q("select portal.offboard_person($1)", [other]);
    expect(await fields(other)).toEqual(ALL_NULL);
  });

  it("declining clears all five; reinstating leaves details_answered_at null", async () => {
    const sup = await person("sup@example.com", { role: "super_admin" });
    const other = await person("other@example.com");
    await seed(other, { name: "Sis. Ann", month: 3, day: 4, year: 1980 });

    const q = await asUser(db, sup, { aal: "aal2" });
    await q("update public.profiles set status = 'declined' where id = $1", [other]);
    expect(await fields(other)).toEqual(ALL_NULL);

    await q("update public.profiles set status = 'approved' where id = $1", [other]);
    expect(await fields(other)).toEqual(ALL_NULL);
  });

  it("admin_clear_preferred_name: 42501 for an admin, 22023 for an unknown profile, clears and audits for a super admin at aal2", async () => {
    const sup = await person("sup@example.com", { role: "super_admin" });
    const admin = await person("admin@example.com", { role: "admin" });
    const other = await person("other@example.com");
    await seed(other, { name: "Pastor John", month: 3, day: 4 });
    await db.query("delete from public.audit_log");

    const a = await asUser(db, admin, { aal: "aal2" });
    await expect(a("select portal.admin_clear_preferred_name($1)", [other])).rejects.toMatchObject({ code: "42501" });

    const s = await asUser(db, sup, { aal: "aal2" });
    await expect(
      s("select portal.admin_clear_preferred_name($1)", ["00000000-0000-0000-0000-000000000000"]),
    ).rejects.toMatchObject({ code: "22023" });

    await s("select portal.admin_clear_preferred_name($1)", [other]);
    expect(await fields(other)).toMatchObject({ preferred_name: null, birthday_month: 3, birthday_day: 4 });
    const { rows } = await db.query("select actor_id, action, target_type, target_id from public.audit_log");
    expect(rows).toEqual([
      { actor_id: sup, action: "profile.preferred_name_cleared", target_type: "profile", target_id: other },
    ]);
  });

  it("calendar_feeds.include_birthdays defaults to false and the owner can set it", async () => {
    const me = await person("me@example.com");
    const q = await asUser(db, me);
    await q("insert into public.calendar_feeds (profile_id) values ($1)", [me]);
    expect(await q("select include_birthdays from public.calendar_feeds where profile_id = $1", [me])).toEqual([
      { include_birthdays: false },
    ]);
    await q("update public.calendar_feeds set include_birthdays = true where profile_id = $1", [me]);
    expect(await q("select include_birthdays from public.calendar_feeds where profile_id = $1", [me])).toEqual([
      { include_birthdays: true },
    ]);
  });

});
