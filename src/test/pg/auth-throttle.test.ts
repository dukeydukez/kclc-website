import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

// Durable sign-in, sign-up, magic-link and reset throttles:
// portal.auth_attempt_log + portal.record_auth_attempt(action, key_hash).

const RECORD = "select portal.record_auth_attempt($1, $2) as allowed";
const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function attempt(action: string, key: string): Promise<boolean> {
  const rows = await (await asService(db))<{ allowed: boolean }>(RECORD, [action, key]);
  return rows[0].allowed;
}

async function rowCount(): Promise<number> {
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from portal.auth_attempt_log");
  return rows[0].n;
}

describe("portal.record_auth_attempt", () => {
  it("allows each action up to its hourly limit, then refuses without logging", async () => {
    const limits: Record<string, number> = { signup: 20, signin: 10, signin_ip: 30, magic_link: 5, reset: 5 };
    for (const [action, limit] of Object.entries(limits)) {
      for (let i = 0; i < limit; i += 1) expect(await attempt(action, KEY_A)).toBe(true);
      expect(await attempt(action, KEY_A)).toBe(false);
    }
    expect(await rowCount()).toBe(20 + 10 + 30 + 5 + 5);
  });

  it("counts each action and key separately", async () => {
    for (let i = 0; i < 5; i += 1) await attempt("reset", KEY_A);
    expect(await attempt("reset", KEY_A)).toBe(false);
    expect(await attempt("reset", KEY_B)).toBe(true);
    expect(await attempt("magic_link", KEY_A)).toBe(true);
  });

  it("stops counting attempts older than an hour", async () => {
    await db.query(
      `insert into portal.auth_attempt_log (action, key_hash, attempted_at)
       select 'signup', $1, now() - interval '61 minutes' from generate_series(1, 20)`,
      [KEY_A],
    );
    expect(await attempt("signup", KEY_A)).toBe(true);
    await db.query(
      `insert into portal.auth_attempt_log (action, key_hash, attempted_at)
       select 'signup', $1, now() - interval '59 minutes' from generate_series(1, 19)`,
      [KEY_A],
    );
    expect(await attempt("signup", KEY_A)).toBe(false);
  });

  it("stores only the key hash, and refuses anything that isn't one", async () => {
    await attempt("signin", KEY_A);
    const { rows } = await db.query<{ action: string; key_hash: string }>(
      "select action, key_hash from portal.auth_attempt_log",
    );
    expect(rows).toEqual([{ action: "signin", key_hash: KEY_A }]);
    for (const raw of ["m@example.com", "203.0.113.9", "10.0.0.1:m@example.com", "A".repeat(64), ""]) {
      await expect(attempt("signin", raw)).rejects.toThrow(/key/);
    }
    await expect(attempt("drop table", KEY_A)).rejects.toThrow(/action/);
    expect(await rowCount()).toBe(1);
  });

  it("keeps raw values out of the table even when written directly", async () => {
    await expect(
      db.query("insert into portal.auth_attempt_log (action, key_hash) values ('signin', 'm@example.com')"),
    ).rejects.toThrow(/check/);
  });

  it("is service_role only, and the table is closed to API roles", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into auth.users (email, raw_user_meta_data) values ('admin@kclc.test', '{}') returning id",
    );
    await db.query("update public.profiles set status = 'approved', church_role = 'admin', mfa_required_from = '2999-01-01' where id = $1", [rows[0].id]);
    const user = await asUser(db, rows[0].id, { aal: "aal2" });
    const anon = await asAnon(db);
    for (const q of [user, anon]) {
      await expect(q(RECORD, ["signin", KEY_A])).rejects.toThrow(/permission denied/);
      await expect(q("select * from portal.auth_attempt_log")).rejects.toThrow(/permission denied/);
    }
    expect(await rowCount()).toBe(0);
  });

  it("is security definer with a pinned search_path and RLS on its table", async () => {
    const fn = await db.query<{ secdef: boolean; config: string[] | null }>(
      `select p.prosecdef as secdef, p.proconfig as config
       from pg_proc p join pg_namespace s on s.oid = p.pronamespace
       where s.nspname = 'portal' and p.proname = 'record_auth_attempt'`,
    );
    expect(fn.rows[0].secdef).toBe(true);
    expect(fn.rows[0].config).toContain('search_path=""');
    const table = await db.query<{ rls: boolean }>(
      "select relrowsecurity as rls from pg_class where oid = 'portal.auth_attempt_log'::regclass",
    );
    expect(table.rows[0].rls).toBe(true);
    const policies = await db.query<{ n: number }>(
      "select count(*)::int as n from pg_policies where schemaname = 'portal' and tablename = 'auth_attempt_log'",
    );
    expect(policies.rows[0].n).toBe(0);
  });
});

describe("portal.prune_logs with auth attempts", () => {
  it("deletes auth attempts older than a day and keeps the other logs' pruning", async () => {
    await db.query(
      `insert into portal.auth_attempt_log (action, key_hash, attempted_at) values
         ('signin', $1, now() - interval '25 hours'), ('signin', $1, now() - interval '23 hours')`,
      [KEY_A],
    );
    const { rows } = await db.query<{ id: string }>(
      "insert into auth.users (email, raw_user_meta_data) values ('a@kclc.test', '{}') returning id",
    );
    await db.query(
      `insert into portal.announcement_log (sender_id, sent_at) values
         ($1, now() - interval '49 hours'), ($1, now() - interval '47 hours')`,
      [rows[0].id],
    );
    await (await asService(db))("select portal.prune_logs()");
    expect(await rowCount()).toBe(1);
    const posts = await db.query<{ n: number }>("select count(*)::int as n from portal.announcement_log");
    expect(posts.rows[0].n).toBe(1);
  });
});
