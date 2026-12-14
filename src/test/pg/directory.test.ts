import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

type ChurchRole = "admin" | "leadership" | "staff" | "member";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(
  email: string,
  opts: { role?: ChurchRole; status?: string; mfaFrom?: string | null; showEmail?: boolean; showPhone?: boolean } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0], phone: "416-555-0100" })],
  );
  await db.query(
    `update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = coalesce($4::date, case when $3::church_role in ('admin', 'leadership') then '2999-01-01'::date end),
       directory_show_email = $5, directory_show_phone = $6 where id = $1`,
    [rows[0].id, opts.status ?? "approved", opts.role ?? "staff", opts.mfaFrom ?? null, opts.showEmail ?? false, opts.showPhone ?? false],
  );
  return rows[0].id;
}

const RECORD = "select portal.record_contact($1) as ok";

async function record(q: Awaited<ReturnType<typeof asUser>>, to: string): Promise<boolean> {
  const rows = await q<{ ok: boolean }>(RECORD, [to]);
  return rows[0].ok;
}

async function logCount(sender: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from portal.contact_log where sender_id = $1", [sender]);
  return rows[0].n;
}

describe("portal.record_contact", () => {
  it("allows five in an hour and refuses the sixth, recording only the five", async () => {
    const sender = await person("sender@kclc.test");
    const to = await person("to@kclc.test");
    const q = await asUser(db, sender);
    for (let i = 0; i < 5; i++) expect(await record(q, to)).toBe(true);
    expect(await record(q, to)).toBe(false);
    expect(await logCount(sender)).toBe(5);
  });

  it("counts per sender, not per recipient or globally", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const to = await person("to@kclc.test");
    const other = await person("other@kclc.test");
    const qa = await asUser(db, a);
    for (let i = 0; i < 5; i++) await record(qa, i % 2 ? to : other);
    expect(await record(qa, other)).toBe(false);
    expect(await record(await asUser(db, b), to)).toBe(true);
  });

  it("doesn't count rows older than an hour", async () => {
    const sender = await person("sender@kclc.test");
    const to = await person("to@kclc.test");
    const q = await asUser(db, sender);
    for (let i = 0; i < 5; i++) await record(q, to);
    await db.query("update portal.contact_log set sent_at = now() - interval '61 minutes' where sender_id = $1", [sender]);
    expect(await record(q, to)).toBe(true);
  });

  it("refuses self-contact and records nothing", async () => {
    const sender = await person("sender@kclc.test");
    expect(await record(await asUser(db, sender), sender)).toBe(false);
    expect(await logCount(sender)).toBe(0);
  });

  it("refuses pending, declined, suspended and unknown recipients", async () => {
    const sender = await person("sender@kclc.test");
    const q = await asUser(db, sender);
    for (const status of ["pending", "declined", "suspended"]) {
      const to = await person(`${status}@kclc.test`, { status });
      expect(await record(q, to), status).toBe(false);
    }
    expect(await record(q, "33333333-3333-4333-8333-333333333333")).toBe(false);
    expect(await logCount(sender)).toBe(0);
  });

  it("refuses an unapproved or suspended sender with a live session", async () => {
    const to = await person("to@kclc.test");
    for (const status of ["pending", "suspended"]) {
      const sender = await person(`${status}@kclc.test`, { status });
      expect(await record(await asUser(db, sender), to), status).toBe(false);
      expect(await logCount(sender)).toBe(0);
    }
  });

  it("refuses leadership past their two-factor date at aal1, allows them at aal2", async () => {
    const lead = await person("lead@kclc.test", { role: "leadership", mfaFrom: "2026-01-01" });
    const to = await person("to@kclc.test");
    expect(await record(await asUser(db, lead), to)).toBe(false);
    expect(await record(await asUser(db, lead, { aal: "aal2" }), to)).toBe(true);
  });

  it("refuses anon outright, and returns false with no signed-in user", async () => {
    const to = await person("to@kclc.test");
    await expect((await asAnon(db))(RECORD, [to])).rejects.toThrow(/permission denied/);
    const rows = await (await asService(db))<{ ok: boolean }>(RECORD, [to]);
    expect(rows[0].ok).toBe(false);
    const { rows: all } = await db.query<{ n: number }>("select count(*)::int as n from portal.contact_log");
    expect(all[0].n).toBe(0);
  });

  it("keeps the log out of reach of signed-in people", async () => {
    const sender = await person("sender@kclc.test", { role: "admin" });
    const q = await asUser(db, sender);
    await expect(q("select * from portal.contact_log")).rejects.toThrow(/permission denied/);
    await expect(
      q("insert into portal.contact_log (sender_id, recipient_id) values ($1, $1)", [sender]),
    ).rejects.toThrow(/permission denied/);
    await expect(q("delete from portal.contact_log")).rejects.toThrow(/permission denied/);
  });
});

describe("portal.directory_contacts", () => {
  const BATCH = "select profile_id, email, phone from portal.directory_contacts() order by profile_id";
  const ONE = "select email, phone from portal.profile_contact($1)";

  it("matches portal.profile_contact for every approved person, for staff, self and admin", async () => {
    const staff = await person("staff@kclc.test");
    const admin = await person("admin@kclc.test", { role: "admin" });
    await person("open@kclc.test", { showEmail: true, showPhone: true });
    await person("half@kclc.test", { showPhone: true });
    await person("hidden@kclc.test");
    await person("waiting@kclc.test", { status: "pending", showEmail: true });
    await person("gone@kclc.test", { status: "suspended", showEmail: true });

    for (const viewer of [staff, admin]) {
      const q = await asUser(db, viewer);
      const batch = await q<{ profile_id: string; email: string | null; phone: string | null }>(BATCH);
      const { rows: approved } = await db.query<{ id: string }>(
        "select id from public.profiles where status = 'approved' order by id",
      );
      expect(batch.map((r) => r.profile_id)).toEqual(approved.map((r) => r.id));
      for (const row of batch) {
        const single = await q<{ email: string | null; phone: string | null }>(ONE, [row.profile_id]);
        expect({ email: row.email, phone: row.phone }).toEqual(single[0]);
      }
    }
  });

  it("shows opted-in fields only, to a staff viewer", async () => {
    const staff = await person("staff@kclc.test");
    const open = await person("open@kclc.test", { showEmail: true });
    const hidden = await person("hidden@kclc.test");
    const rows = await (await asUser(db, staff))<{ profile_id: string; email: string | null; phone: string | null }>(BATCH);
    expect(rows.find((r) => r.profile_id === open)).toMatchObject({ email: "open@kclc.test", phone: null });
    expect(rows.find((r) => r.profile_id === hidden)).toMatchObject({ email: null, phone: null });
  });

  it("returns nothing to pending, suspended, or gated callers, and refuses anon", async () => {
    await person("open@kclc.test", { showEmail: true });
    const pending = await person("p@kclc.test", { status: "pending" });
    const suspended = await person("s@kclc.test", { status: "suspended" });
    const lead = await person("lead@kclc.test", { role: "leadership", mfaFrom: "2026-01-01" });
    for (const id of [pending, suspended, lead]) expect(await (await asUser(db, id))(BATCH)).toEqual([]);
    expect(await (await asUser(db, lead, { aal: "aal2" }))(BATCH)).not.toEqual([]);
    await expect((await asAnon(db))(BATCH)).rejects.toThrow(/permission denied/);
  });
});
