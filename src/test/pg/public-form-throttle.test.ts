import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, createTestDb } from "./db";

// The public contact and newsletter forms share the durable throttle:
// portal.record_auth_attempt(action, key_hash) with the 'contact' and 'subscribe' actions.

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

describe("portal.record_auth_attempt for the public forms", () => {
  it.each(["contact", "subscribe"])("allows %s 5 times an hour per key, then refuses", async (action) => {
    for (let i = 0; i < 5; i += 1) expect(await attempt(action, KEY_A)).toBe(true);
    expect(await attempt(action, KEY_A)).toBe(false);
    expect(await attempt(action, KEY_B)).toBe(true);
  });

  it("counts contact and subscribe separately from each other and from the auth actions", async () => {
    for (let i = 0; i < 5; i += 1) await attempt("contact", KEY_A);
    expect(await attempt("contact", KEY_A)).toBe(false);
    expect(await attempt("subscribe", KEY_A)).toBe(true);
    expect(await attempt("signup", KEY_A)).toBe(true);
  });

  it("keeps the auth actions' limits", async () => {
    const limits: Record<string, number> = { signup: 20, signin: 10, signin_ip: 30, magic_link: 5, reset: 5 };
    for (const [action, limit] of Object.entries(limits)) {
      for (let i = 0; i < limit; i += 1) expect(await attempt(action, KEY_B)).toBe(true);
      expect(await attempt(action, KEY_B)).toBe(false);
    }
  });

  it("allows push_save 10 times an hour per key, apart from every other action", async () => {
    for (let i = 0; i < 10; i += 1) expect(await attempt("push_save", KEY_A)).toBe(true);
    expect(await attempt("push_save", KEY_A)).toBe(false);
    expect(await attempt("push_save", KEY_B)).toBe(true);
    expect(await attempt("contact", KEY_A)).toBe(true);
  });

  it("still refuses unknown actions and raw keys", async () => {
    await expect(attempt("newsletter", KEY_A)).rejects.toThrow(/action/);
    await expect(attempt("contact", "203.0.113.9")).rejects.toThrow(/key/);
    await expect(
      db.query("insert into portal.auth_attempt_log (action, key_hash) values ('newsletter', $1)", [KEY_A]),
    ).rejects.toThrow(/check/);
  });

  it("lets prune_logs clear old public form attempts", async () => {
    await db.query(
      `insert into portal.auth_attempt_log (action, key_hash, attempted_at) values
         ('contact', $1, now() - interval '25 hours'), ('subscribe', $1, now() - interval '23 hours')`,
      [KEY_A],
    );
    await (await asService(db))("select portal.prune_logs()");
    const { rows } = await db.query<{ action: string }>("select action from portal.auth_attempt_log");
    expect(rows).toEqual([{ action: "subscribe" }]);
  });

  it("stays security definer with a pinned search_path", async () => {
    const fn = await db.query<{ secdef: boolean; config: string[] | null }>(
      `select p.prosecdef as secdef, p.proconfig as config
       from pg_proc p join pg_namespace s on s.oid = p.pronamespace
       where s.nspname = 'portal' and p.proname = 'record_auth_attempt'`,
    );
    expect(fn.rows).toHaveLength(1);
    expect(fn.rows[0].secdef).toBe(true);
    expect(fn.rows[0].config).toContain('search_path=""');
  });
});
