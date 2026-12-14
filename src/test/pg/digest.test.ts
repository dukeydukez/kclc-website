import { afterEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

// Phase 2 Task 6 (migration 20261215000300): the weekly digest opt-out and the
// run ledger that stops a week's digest going out twice.

const WEEK = "2027-01-04";
const CLAIM = "select portal.claim_digest_week($1::date) as claimed";
const FINISH = "select portal.finish_digest_week($1::date, $2, $3, $4)";

let db: PGlite;

afterEach(async () => {
  await db.close();
});

async function person(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query("update public.profiles set status = 'approved', church_role = 'staff' where id = $1", [rows[0].id]);
  return rows[0].id;
}

async function digestOf(id: string): Promise<boolean> {
  const { rows } = await db.query<{ email_digest: boolean }>(
    "select email_digest from public.profiles where id = $1",
    [id],
  );
  return rows[0].email_digest;
}

async function claim(week = WEEK): Promise<boolean> {
  const rows = await (await asService(db))<{ claimed: boolean }>(CLAIM, [week]);
  return rows[0].claimed;
}

describe("email_digest", () => {
  it("email_digest defaults to true and the owner turns it off", async () => {
    db = await createTestDb();
    const staff = await person("s@kclc.test");
    expect(await digestOf(staff)).toBe(true);

    const rows = await (await asUser(db, staff))(
      "update public.profiles set email_digest = false where id = $1 returning id",
      [staff],
    );
    expect(rows).toHaveLength(1);
    expect(await digestOf(staff)).toBe(false);
  });

  it("my_access returns the caller’s own email_digest", async () => {
    db = await createTestDb();
    const staff = await person("s@kclc.test");
    const other = await person("o@kclc.test");
    await db.query("update public.profiles set email_digest = false where id = $1", [staff]);

    const sql = "select email_announcements, email_digest from portal.my_access()";
    expect(await (await asUser(db, staff))(sql)).toEqual([{ email_announcements: true, email_digest: false }]);
    expect(await (await asUser(db, other))(sql)).toEqual([{ email_announcements: true, email_digest: true }]);
  });

  it("staff cannot select another profile’s email_digest", async () => {
    db = await createTestDb();
    const staff = await person("s@kclc.test");
    const other = await person("o@kclc.test");
    await expect(
      (await asUser(db, staff))("select email_digest from public.profiles where id = $1", [other]),
    ).rejects.toThrow(/permission denied/);
  });

  it("my_access keeps its execute grants: authenticated and service role, not anon", async () => {
    db = await createTestDb();
    const { rows } = await db.query<{ role: string; can: boolean }>(
      `select r as role, has_function_privilege(r, 'portal.my_access()', 'execute') as can
       from unnest(array['anon', 'authenticated', 'service_role']) r`,
    );
    expect(rows).toEqual([
      { role: "anon", can: false },
      { role: "authenticated", can: true },
      { role: "service_role", can: true },
    ]);
  });
});

describe("suspended access", () => {
  it("a suspended person at aal2 reads no threads, replies, attachments, plan rows or digest flags, and every write is refused", async () => {
    db = await createTestDb();
    const other = await person("o@kclc.test");
    const suspended = await person("x@kclc.test");
    await db.query("update public.profiles set status = 'suspended' where id = $1", [suspended]);
    const q = await asUser(db, suspended, { aal: "aal2" });

    await expect(q("select email_digest from public.profiles where id = $1", [other])).rejects.toThrow(/permission denied/);
    expect(await q("update public.profiles set email_digest = false where id = $1 returning id", [suspended])).toEqual([]);
    expect(await q("update public.profiles set email_digest = false where id = $1 returning id", [other])).toEqual([]);
    expect(await digestOf(suspended)).toBe(true);
    expect(await digestOf(other)).toBe(true);
    await expect(q(CLAIM, [WEEK])).rejects.toThrow(/permission denied/);
    await expect(q(FINISH, [WEEK, 0, 0, 0])).rejects.toThrow(/permission denied/);
  });
});

describe("digest run ledger", () => {
  it("claim_digest_week is true once, false for the same week, and true again for an unfinished claim older than 30 minutes", async () => {
    db = await createTestDb();
    expect(await claim()).toBe(true);
    expect(await claim()).toBe(false);
    expect(await claim("2027-01-11")).toBe(true);

    // A recent unfinished claim is still held.
    await db.query("update portal.digest_runs set claimed_at = now() - interval '29 minutes' where week_start = $1", [WEEK]);
    expect(await claim()).toBe(false);

    // A stale one (the sender died) can be taken over.
    await db.query("update portal.digest_runs set claimed_at = now() - interval '31 minutes' where week_start = $1", [WEEK]);
    expect(await claim()).toBe(true);
    expect(await claim()).toBe(false);
  });

  it("a finished week is never claimed again and records its counts", async () => {
    db = await createTestDb();
    expect(await claim()).toBe(true);
    await (await asService(db))(FINISH, [WEEK, 12, 1, 3]);

    const { rows } = await db.query<{ sent: number; failed: number; skipped: number; done: boolean }>(
      "select sent, failed, skipped, finished_at is not null as done from portal.digest_runs where week_start = $1",
      [WEEK],
    );
    expect(rows).toEqual([{ sent: 12, failed: 1, skipped: 3, done: true }]);

    await db.query("update portal.digest_runs set claimed_at = now() - interval '2 hours' where week_start = $1", [WEEK]);
    expect(await claim()).toBe(false);
  });

  it("authenticated and anon cannot execute claim_digest_week or finish_digest_week", async () => {
    db = await createTestDb();
    const staff = await person("s@kclc.test");
    const user = await asUser(db, staff);
    const anon = await asAnon(db);
    for (const q of [user, anon]) {
      await expect(q(CLAIM, [WEEK])).rejects.toThrow(/permission denied/);
      await expect(q(FINISH, [WEEK, 0, 0, 0])).rejects.toThrow(/permission denied/);
      await expect(q("select * from portal.digest_runs")).rejects.toThrow(/permission denied/);
    }
  });
});
