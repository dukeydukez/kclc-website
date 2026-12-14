import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asUser, createTestDb } from "./db";

// Migration 20261216000100: section_visits and portal.mark_seen, the data
// behind the What's New card and nav dots.

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, opts: { role?: string; status?: string; mfaFrom?: string } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = $3::account_status, church_role = $2::church_role,
            mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership')
              then $4::date end
      where id = $1`,
    [rows[0].id, role, opts.status ?? "approved", opts.mfaFrom ?? "2999-01-01"],
  );
  return rows[0].id;
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

/** Backdates a visit the way a past session would have, bypassing the stamp trigger. */
async function backdate(id: string, interval: string): Promise<void> {
  await db.exec("alter table public.section_visits disable trigger section_visits_stamp");
  await db.query("update public.section_visits set seen_at = now() - $2::interval where profile_id = $1", [id, interval]);
  await db.exec("alter table public.section_visits enable trigger section_visits_stamp");
}

const MARK = "select portal.mark_seen($1::portal_section[])";
const visitCount = async (id: string) =>
  Number(
    (await db.query<{ n: number }>("select count(*)::int as n from public.section_visits where profile_id = $1", [id]))
      .rows[0].n,
  );

describe("section_visits", () => {
  it("marks a section seen with the database clock", async () => {
    const a = await person("a@kclc.test");
    const q = await asUser(db, a);
    const [{ before }] = await q<{ before: string }>("select clock_timestamp()::text as before");
    await q(MARK, [["forum"]]);
    const [{ after }] = await q<{ after: string }>("select clock_timestamp()::text as after");
    const rows = await q<{ seen_at: string; ok: boolean }>(
      "select seen_at::text, (seen_at between $1::timestamptz and $2::timestamptz) as ok from public.section_visits",
      [before, after],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].ok).toBe(true);
  });

  it("mark_seen accepts changes", async () => {
    const a = await person("a@kclc.test");
    const q = await asUser(db, a);
    await q("select portal.mark_seen(array['changes']::public.portal_section[])");
    const rows = await q<{ section: string }>("select section::text from public.section_visits");
    expect(rows).toEqual([{ section: "changes" }]);
  });

  it("calling it again moves seen_at forward and keeps one row", async () => {
    const a = await person("a@kclc.test");
    const q = await asUser(db, a);
    await q(MARK, [["forum", "calendar"]]);
    await backdate(a, "2 days");
    await q(MARK, [["forum"]]);
    const rows = await q<{ section: string; recent: boolean }>(
      "select section, (seen_at > now() - interval '1 minute') as recent from public.section_visits order by section",
    );
    expect(rows).toEqual([
      { section: "calendar", recent: false },
      { section: "forum", recent: true },
    ]);
  });

  it("ignores a seen_at a caller tries to send", async () => {
    const a = await person("a@kclc.test");
    const q = await asUser(db, a);
    await q(MARK, [["updates"]]);
    await q("update public.section_visits set seen_at = '2000-01-01'");
    const [row] = await q<{ old: boolean }>("select (seen_at < '2001-01-01') as old from public.section_visits");
    expect(row.old).toBe(false);
  });

  it("a person can't read or write someone else's visits", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await (await asUser(db, a))(MARK, [["forum"]]);
    const qb = await asUser(db, b);
    expect(await qb("select * from public.section_visits where profile_id = $1", [a])).toHaveLength(0);
    expect(
      await sqlState(qb("insert into public.section_visits (profile_id, section) values ($1, 'forum')", [a])),
    ).toBe("42501");
    // Backdate A's visit, let B try to update it. The stamp trigger would move
    // seen_at to now() if the write got through, so an unmoved value proves RLS held.
    await backdate(a, "2 days");
    await qb("update public.section_visits set seen_at = now() where profile_id = $1", [a]);
    const [{ stale }] = (
      await db.query<{ stale: boolean }>(
        "select (seen_at < now() - interval '1 day') as stale from public.section_visits where profile_id = $1",
        [a],
      )
    ).rows;
    expect(stale).toBe(true);
  });

  it("anon has no access", async () => {
    const q = await asAnon(db);
    expect(await sqlState(q("select * from public.section_visits"))).toBe("42501");
    expect(await sqlState(q(MARK, [["forum"]]))).toBe("42501");
  });

  it("pending people can't mark seen", async () => {
    const p = await person("p@kclc.test", { status: "pending" });
    const q = await asUser(db, p);
    expect(await sqlState(q(MARK, [["forum"]]))).toBe("42501");
    expect(await visitCount(p)).toBe(0);
  });

  it("MFA gate applies: an admin at aal1 past mfa_required_from is refused", async () => {
    const admin = await person("admin@kclc.test", { role: "admin", mfaFrom: "2020-01-01" });
    expect(await sqlState((await asUser(db, admin, { aal: "aal1" }))(MARK, [["forum"]]))).toBe("42501");
    expect(await visitCount(admin)).toBe(0);
    await (await asUser(db, admin, { aal: "aal2" }))(MARK, [["forum"]]);
    expect(await visitCount(admin)).toBe(1);
  });

  it("rows go when the profile goes", async () => {
    const a = await person("a@kclc.test");
    await (await asUser(db, a))(MARK, [["forum", "calendar", "updates"]]);
    expect(await visitCount(a)).toBe(3);
    await db.query("delete from auth.users where id = $1", [a]);
    expect(await visitCount(a)).toBe(0);
  });

  it("staff can't see leadership-only events through the new-since count", async () => {
    const staff = await person("s@kclc.test");
    const lead = await person("l@kclc.test", { role: "leadership" });
    const qs = await asUser(db, staff);
    await qs(MARK, [["calendar"]]);
    await db.query(
      `insert into public.events (title, starts_at, ends_at, status, visibility, created_by)
       values ('Elders only', now() + interval '1 day', now() + interval '1 day 1 hour', 'confirmed', 'leadership', $1)`,
      [lead],
    );
    await db.query("update public.events set created_at = now() + interval '1 minute'");
    const NEW =
      "select count(*)::int as n from public.events where created_at > (select seen_at from public.section_visits where section = 'calendar' and profile_id = (select auth.uid()))";
    expect((await qs<{ n: number }>(NEW))[0].n).toBe(0);
    const ql = await asUser(db, lead);
    await ql(MARK, [["calendar"]]);
    await backdate(lead, "1 hour");
    expect((await ql<{ n: number }>(NEW))[0].n).toBe(1);
  });
});
