import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";
import { seedViewAsFixture, type ViewAsFixture } from "./view-as-fixture";

// View-as, task 3 (migration 20261227000300): while a Super Admin views as
// someone, every write is refused. Tables carry the refuse_while_viewing
// trigger (P0001 view_as_read_only); storage.objects and the presence topic
// get restrictive policies.

const SESSION = "44444444-4444-4444-8444-444444444444";
const EXEMPT = ["portal.view_as_sessions", "public.audit_log"];
const READ_ONLY = /view_as_read_only/;

/**
 * Tables the fixture leaves empty, so there is no row to fire a row trigger
 * on. The catalog test still proves each carries the trigger; this list is
 * asserted against the fixture so a table that gains rows gets the write test.
 */
const KNOWN_EMPTY: string[] = [];

/** Rows for the tables the fixture leaves empty: logs and queues only trusted writers fill. */
async function seedEmptyTables(): Promise<void> {
  const hex = "ab".repeat(32);
  await db.query("insert into portal.announcement_log (sender_id) values ($1)", [f.leadership]);
  await db.query("insert into portal.auth_attempt_log (action, key_hash) values ('signin', $1)", [hex]);
  await db.query("insert into portal.contact_log (sender_id, recipient_id) values ($1, $2)", [f.admin, f.staff]);
  await db.query("insert into portal.digest_runs (week_start) values ('2026-12-21')");
  await db.query("insert into portal.forum_log (author_id) values ($1)", [f.staff]);
  await db.query(
    "insert into portal.mfa_factor_ledger (factor_id, user_id, source) values (gen_random_uuid(), $1, 'audit')",
    [f.admin],
  );
  await db.query(
    "insert into portal.security_alert_outbox (profile_id, event, dedupe_key) values ($1, 'factor_added', 'probe')",
    [f.admin],
  );
  await db.query("insert into portal.upload_log (uploader_id) values ($1)", [f.staff]);
  await db.query("insert into public.sensitive_unlocks (profile_id, session_id, folder_id) values ($1, $2, $3)", [
    f.sensitiveMember,
    SESSION,
    f.folders.prayer,
  ]);
}

let db: PGlite;
let f: ViewAsFixture;

type Outcome = { code?: string; message?: string; rows: number };
type Claims = Record<string, unknown>;

beforeEach(async () => {
  db = await createTestDb();
  f = await seedViewAsFixture(db);
});

afterEach(async () => {
  await db.close();
});

function viewingClaims(): Claims {
  return { sub: f.superAdmin, role: "authenticated", aal: "aal2", session_id: SESSION };
}

function userClaims(id: string): Claims {
  return { sub: id, role: "authenticated", aal: "aal2", session_id: `${SESSION.slice(0, -1)}5` };
}

/**
 * start_view_as refuses a Super Admin target (20261227000400), but a target can
 * still be promoted mid-view, so that identity stays covered: stage its row
 * directly, as the superuser, the way start_view_as would have written it.
 */
async function begin(q: Query, target: string): Promise<void> {
  if (target === f.otherSuperAdmin) {
    await db.query(
      "insert into portal.view_as_sessions (session_id, admin_id, target_id, expires_at) values ($1, $2, $3, now() + interval '30 minutes') on conflict (session_id) do update set target_id = excluded.target_id, expires_at = excluded.expires_at",
      [SESSION, f.superAdmin, target],
    );
    return;
  }
  await q("select portal.start_view_as($1)", [target]);
}

async function startViewing(target: string): Promise<Query> {
  const q = await asUser(db, f.superAdmin, { aal: "aal2", sessionId: SESSION });
  await begin(q, target);
  return q;
}

/**
 * Runs one statement with the given claims, as `role` (or as the superuser
 * when null, which bypasses RLS and privileges so only triggers can refuse),
 * and always rolls back.
 */
async function attempt(claims: Claims, role: string | null, sql: string, params: unknown[] = []): Promise<Outcome> {
  let outcome: Outcome = { rows: 0 };
  await db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    if (role) await tx.query(`set local role ${role}`);
    try {
      const result = await tx.query(sql, params);
      outcome = { rows: result.affectedRows ?? result.rows.length };
    } catch (error) {
      const e = error as { code?: string; message?: string };
      outcome = { code: e.code, message: e.message, rows: 0 };
    }
    await tx.rollback();
  });
  return outcome;
}

function expectReadOnly(outcome: Outcome, label: string): void {
  expect({ label, code: outcome.code, message: outcome.message }).toEqual({
    label,
    code: "P0001",
    message: "view_as_read_only",
  });
}

type TableInfo = { rel: string; first: string; cols: string; n: number };

/** Every base table in public and portal but the two exceptions, with what the write probes need. */
async function coveredTables(): Promise<TableInfo[]> {
  const { rows } = await db.query<{ rel: string; first: string; cols: string }>(
    `select format('%I.%I', t.table_schema, t.table_name) as rel,
            (select quote_ident(a.attname) from pg_attribute a
              where a.attrelid = format('%I.%I', t.table_schema, t.table_name)::regclass
                and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity <> 'a'
              order by a.attnum limit 1) as first,
            (select string_agg(quote_ident(a.attname), ', ' order by a.attnum) from pg_attribute a
              where a.attrelid = format('%I.%I', t.table_schema, t.table_name)::regclass
                and a.attnum > 0 and not a.attisdropped and a.attgenerated = '') as cols
       from information_schema.tables t
      where t.table_schema in ('public', 'portal') and t.table_type = 'BASE TABLE'
        and format('%s.%s', t.table_schema, t.table_name) <> all($1::text[])
      order by 1`,
    [EXEMPT],
  );
  const out: TableInfo[] = [];
  for (const r of rows) {
    const { rows: c } = await db.query<{ n: number }>(`select count(*)::int as n from ${r.rel}`);
    out.push({ ...r, n: c[0].n });
  }
  return out;
}

function probes(t: TableInfo): [string, string][] {
  const row = `ctid = (select ctid from ${t.rel} limit 1)`;
  return [
    ["update", `update ${t.rel} set ${t.first} = ${t.first} where ${row}`],
    ["delete", `delete from ${t.rel} where ${row}`],
    ["insert", `insert into ${t.rel} (${t.cols}) overriding system value select ${t.cols} from ${t.rel} limit 1`],
  ];
}

describe("tables", () => {
  it("every public and portal table carries refuse_while_viewing", async () => {
    const tables = await coveredTables();
    expect(tables.length).toBeGreaterThan(30);
    const { rows } = await db.query<{ rel: string; ok: boolean }>(
      `select format('%I.%I', n.nspname, c.relname) as rel,
              t.tgenabled = 'O'
              and (t.tgtype & 1) = 1          -- row level
              and (t.tgtype & 2) = 2          -- before
              and (t.tgtype & 4) = 4          -- insert
              and (t.tgtype & 8) = 8          -- delete
              and (t.tgtype & 16) = 16        -- update
              and t.tgfoid = 'portal.refuse_while_viewing()'::regprocedure as ok
         from pg_trigger t
         join pg_class c on c.oid = t.tgrelid
         join pg_namespace n on n.oid = c.relnamespace
        where t.tgname = 'refuse_while_viewing' and not t.tgisinternal`,
    );
    const ok = new Map(rows.map((r) => [r.rel, r.ok]));
    expect(tables.filter((t) => ok.get(t.rel) !== true).map((t) => t.rel)).toEqual([]);
    // Nothing exempt carries it, and nothing outside the covered set does either.
    const covered = new Set(tables.map((t) => t.rel));
    expect(rows.map((r) => r.rel).filter((rel) => !covered.has(rel))).toEqual([]);

    // audit_log carries the audit variant instead; view_as_sessions carries no refusal at all.
    const { rows: variants } = await db.query<{ rel: string; tgname: string; ok: boolean }>(
      `select t.tgrelid::regclass::text as rel, t.tgname,
              t.tgenabled = 'O' and (t.tgtype & 31) = 31
              and t.tgfoid = 'portal.refuse_while_viewing_audit()'::regprocedure as ok
         from pg_trigger t
        where not t.tgisinternal
          and t.tgfoid in ('portal.refuse_while_viewing()'::regprocedure,
                           'portal.refuse_while_viewing_audit()'::regprocedure)
          and t.tgrelid in ('public.audit_log'::regclass, 'portal.view_as_sessions'::regclass)`,
    );
    expect(variants).toEqual([{ rel: "audit_log", tgname: "refuse_while_viewing_audit", ok: true }]);
  });

  it("audit_log refuses every write while viewing except the view_as start and end rows", async () => {
    await startViewing(f.admin);
    const insert = (action: string) =>
      `insert into public.audit_log (actor_id, action, target_type, target_id)
       values ('${f.superAdmin}', '${action}', 'profile', '${f.staff}')`;
    const row = "ctid = (select ctid from public.audit_log limit 1)";
    expectReadOnly(await attempt(viewingClaims(), null, insert("ministry.rename")), "audit insert");
    expectReadOnly(await attempt(viewingClaims(), null, `update public.audit_log set action = action where ${row}`), "audit update");
    expectReadOnly(await attempt(viewingClaims(), null, `delete from public.audit_log where ${row}`), "audit delete");
    expect((await attempt(viewingClaims(), null, insert("view_as.start"))).rows).toBe(1);
    expect((await attempt(viewingClaims(), null, insert("view_as.end"))).rows).toBe(1);
    // The API role has no write on audit_log at all, so it can't forge those two either.
    expect((await attempt(viewingClaims(), "authenticated", insert("view_as.start"))).code).toBe("42501");
    // Not viewing, trusted writers log as before.
    expect((await attempt(userClaims(f.superAdmin), null, insert("ministry.rename"))).rows).toBe(1);
  });

  it("every table refuses insert, update and delete while viewing", async () => {
    await seedEmptyTables();
    await startViewing(f.admin);
    const tables = await coveredTables();
    expect(tables.filter((t) => t.n === 0).map((t) => t.rel)).toEqual(KNOWN_EMPTY);

    for (const t of tables.filter((t) => t.n > 0)) {
      for (const [kind, sql] of probes(t)) {
        // As the superuser with the viewing claims: no RLS, no privileges, only the trigger.
        expectReadOnly(await attempt(viewingClaims(), null, sql), `${t.rel} ${kind} (owner)`);

        // As the API role: refused by the trigger, or earlier by a privilege,
        // policy or guard that one of the two identities viewing mixes meets
        // without viewing too (the admin, who reads judge, or the super admin,
        // whom auth.uid() guards such as guard_forum_attachment still judge),
        // or it touches no row at all.
        const viewing = await attempt(viewingClaims(), "authenticated", sql);
        const label = `${t.rel} ${kind} (authenticated)`;
        if (viewing.message === "view_as_read_only") continue;
        if (viewing.code) {
          const admin = await attempt(userClaims(f.admin), "authenticated", sql);
          const self = await attempt(userClaims(f.superAdmin), "authenticated", sql);
          expect({ label, code: viewing.code, matched: [admin.code, self.code].includes(viewing.code) }).toEqual({
            label,
            code: viewing.code,
            matched: true,
          });
        } else {
          expect({ label, rows: viewing.rows }).toEqual({ label, rows: 0 });
        }
      }
    }
  });

  it("guard: the same writes still work for the admin when not viewing", async () => {
    const admin = await asUser(db, f.admin, { aal: "aal2" });
    const [post] = await admin("select id from public.posts where author_id = $1", [f.admin]);
    expect((await admin("update public.posts set title = 'Edited' where id = $1 returning id", [post.id])).length).toBe(1);
    expect(
      (await admin("insert into public.posts (author_id, title, body) values ($1, 'New', 'Body') returning id", [f.admin])).length,
    ).toBe(1);
    expect((await admin("delete from public.posts where id = $1 returning id", [post.id])).length).toBe(1);

    const [event] = await admin("select id from public.events where created_by = $1", [f.admin]);
    expect((await admin("update public.events set title = 'Edited' where id = $1 returning id", [event.id])).length).toBe(1);
    expect((await admin("delete from public.events where id = $1 returning id", [event.id])).length).toBe(1);

    const [folder] = await admin(
      "insert into public.folders (name, ministry_id, visibility) values ('New folder', null, 'all') returning id",
    );
    expect((await admin("update public.folders set name = 'Renamed' where id = $1 returning id", [folder.id])).length).toBe(1);
    expect((await admin("delete from public.folders where id = $1 returning id", [folder.id])).length).toBe(1);
  });

  it("guard: start_view_as and end_view_as still work while viewing", async () => {
    const q = await startViewing(f.staff);
    expect((await q("select portal.is_viewing() as v"))[0].v).toBe(true);
    await q("select portal.start_view_as($1)", [f.lead]);
    expect((await q("select portal.end_view_as('exit') as ended"))[0].ended).toBe(true);
    expect((await q("select portal.is_viewing() as v"))[0].v).toBe(false);
    const { rows } = await db.query<{ action: string }>(
      "select action from public.audit_log where action like 'view_as.%' order by created_at, action",
    );
    expect(rows.map((r) => r.action).sort()).toEqual(["view_as.end", "view_as.end", "view_as.start", "view_as.start"]);
  });

  it("guard: service role and anon are never viewing", async () => {
    await startViewing(f.admin);
    const svc = await asService(db);
    expect((await svc("select portal.is_viewing() as v"))[0].v).toBe(false);
    expect(
      (await svc("insert into public.key_dates (date, label, is_blackout) values ('2027-04-04', 'Easter Monday', false) returning id")).length,
    ).toBe(1);
    expect((await svc("update public.posts set title = title returning id")).length).toBeGreaterThan(0);

    // anon has no usage on the portal schema, so it can neither call
    // is_viewing() nor write a portal table; the superuser acting with anon's
    // claims stands in for a trusted writer reached from a public request.
    const anon = await asAnon(db);
    expect(await anon("select 1 as ok")).toEqual([{ ok: 1 }]);
    const { rows: anonView } = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "anon" })]);
      return tx.query<{ v: boolean }>("select portal.is_viewing() as v");
    });
    expect(anonView[0].v).toBe(false);
    const outcome = await attempt({ role: "anon" }, null, "update public.posts set title = title");
    expect(outcome.code).toBeUndefined();
    expect(outcome.rows).toBeGreaterThan(0);
  });

  it("a write with no auth.uid() never asks whether anyone is viewing", async () => {
    // is_viewing() swapped for one that throws: a trigger that consulted it
    // would fail the write. Service role, cron and the auth admin carry no sub.
    const run = async (claims: Claims) => {
      let out: Outcome[] = [];
      await db.transaction(async (tx) => {
        await tx.query(
          `create or replace function portal.is_viewing() returns boolean
           language plpgsql security definer set search_path = '' as $$
           begin raise exception 'is_viewing_called'; end $$`,
        );
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
        const results: Outcome[] = [];
        for (const sql of [
          "update public.posts set title = title",
          "delete from public.audit_log",
          `insert into public.audit_log (actor_id, action, target_type, target_id)
           values ('${f.superAdmin}', 'ministry.rename', 'profile', '${f.staff}')`,
        ]) {
          await tx.query("savepoint probe");
          try {
            const r = await tx.query(sql);
            results.push({ rows: r.affectedRows ?? 0 });
          } catch (error) {
            const e = error as { code?: string; message?: string };
            results.push({ code: e.code, message: e.message, rows: 0 });
          }
          await tx.query("rollback to savepoint probe");
        }
        out = results;
        await tx.rollback();
      });
      return out;
    };
    for (const o of await run({ role: "service_role" })) {
      expect(o.message).toBeUndefined();
      expect(o.rows).toBeGreaterThan(0);
    }
    // Guard: with a signed-in caller the check runs, so the swap is live.
    for (const o of await run(userClaims(f.staff))) expect(o.message).toBe("is_viewing_called");
  });
});

describe("write RPCs", () => {
  type Staged = { comment: string; revision: number; snapshot: string; draft: string; file: string };

  async function stage(): Promise<Staged> {
    // Unlocks for the super admin and the person viewed, in the viewing
    // session, and a fresh unlock attempt, so the sensitive functions have
    // something to write.
    for (const who of [f.superAdmin, f.sensitiveMember]) {
      await db.query("insert into public.sensitive_unlocks (profile_id, session_id, folder_id) values ($1, $2, $3)", [
        who,
        SESSION,
        f.folders.prayer,
      ]);
    }
    await db.query(
      `insert into public.sensitive_access_log (actor_id, actor_name, kind, folder_id, folder_name)
       values ($1, 'dwayne', 'unlock_attempt', $2, 'Prayer requests')`,
      [f.superAdmin, f.folders.prayer],
    );
    await db.query("update public.profiles set preferred_name = 'Cece' where id = $1", [f.staff]);
    // The admin approves plans; Prayer's plan is final, for reopen_plan.
    await db.query("update public.profiles set approves_plans = true where id = $1", [f.admin]);
    await db.query("update public.ministry_plans set status = 'final', finalized_at = now() where ministry_id = $1", [
      f.ministries.prayer,
    ]);
    const one = async (sql: string, params: unknown[]) => Object.values((await db.query<Record<string, unknown>>(sql, params)).rows[0])[0];
    return {
      comment: (await one("select id from public.plan_comments where author_id = $1", [f.lead])) as string,
      revision: (await one("select revision from public.ministry_plans where ministry_id = $1", [f.ministries.media])) as number,
      snapshot: (await one("select id from public.plan_snapshots where ministry_id = $1", [f.ministries.media])) as string,
      draft: (await one("select id from public.word_drafts where status = $1", ["draft"])) as string,
      file: (await one("select id from public.files where folder_id = $1", [f.folders.prayer])) as string,
    };
  }

  /**
   * Every volatile function in portal or public that authenticated can
   * execute and whose source writes a table (schema-qualified, optionally
   * quoted: search_path is '' everywhere, which the test also asserts).
   */
  async function writingFunctions(): Promise<{ fn: string; path: boolean }[]> {
    const { rows } = await db.query<{ fn: string; path: boolean }>(
      `select n.nspname || '.' || p.proname as fn,
              coalesce('search_path=""' = any(p.proconfig), false) as path
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('portal', 'public') and p.prokind = 'f' and p.provolatile = 'v'
          and p.prorettype <> 'trigger'::regtype
          and has_function_privilege('authenticated', p.oid, 'execute')
          and p.prosrc ~* '(insert\\s+into|update|delete\\s+from)\\s+"?[a-z_]+"?\\.'
        order by 1`,
    );
    return rows;
  }

  /** The view-as functions themselves: they write only the two tables that stay open. */
  const VIEW_AS = ["portal.end_view_as", "portal.start_view_as"];
  /** Writing functions that may run while viewing, with the reason. Expected empty. */
  const ALLOWED: Record<string, string> = {};

  function calls(s: Staged): Record<string, { as: string; sql: string; params?: unknown[] }> {
    const key = "k".repeat(87);
    const auth = "a".repeat(22);
    const mine = `https://fcm.googleapis.com/fcm/send/superAdmin`;
    return {
      "portal.admin_clear_preferred_name": { as: f.otherSuperAdmin, sql: "select portal.admin_clear_preferred_name($1)", params: [f.staff] },
      "portal.begin_sensitive_unlock_attempt": {
        as: f.sensitiveMember,
        sql: "select portal.begin_sensitive_unlock_attempt($1)",
        params: [f.folders.prayer],
      },
      "portal.finalize_plan": { as: f.admin, sql: "select portal.finalize_plan($1, $2)", params: [f.ministries.media, s.snapshot] },
      "portal.forget_push_endpoint": { as: f.staff, sql: "select portal.forget_push_endpoint($1, $2, $3)", params: [mine, key, auth] },
      "portal.lock_my_sensitive_folders": { as: f.sensitiveMember, sql: "select portal.lock_my_sensitive_folders()" },
      "portal.lock_my_session_sensitive_folders": { as: f.sensitiveMember, sql: "select portal.lock_my_session_sensitive_folders()" },
      "portal.log_admin_action": {
        as: f.otherSuperAdmin,
        sql: "select portal.log_admin_action('auth.ban', $1, '{}'::jsonb)",
        params: [f.staff],
      },
      "portal.log_admin_event": {
        as: f.admin,
        sql: "select portal.log_admin_event('ministry.rename', 'ministry', $1, '{}'::jsonb)",
        params: [f.ministries.media],
      },
      "portal.log_sensitive_access": {
        as: f.sensitiveMember,
        sql: "select portal.log_sensitive_access('view', $1, $2)",
        params: [f.folders.prayer, s.file],
      },
      "portal.mark_seen": { as: f.staff, sql: "select portal.mark_seen('{updates}')" },
      "portal.offboard_person": { as: f.otherSuperAdmin, sql: "select portal.offboard_person($1)", params: [f.staff] },
      "portal.queue_test_push": { as: f.staff, sql: "select portal.queue_test_push()" },
      "portal.record_announcement": { as: f.leadership, sql: "select portal.record_announcement()" },
      "portal.record_contact": { as: f.admin, sql: "select portal.record_contact($1)", params: [f.staff] },
      "portal.record_forum_post": { as: f.staff, sql: "select portal.record_forum_post()" },
      "portal.record_sensitive_unlock_failure": {
        as: f.sensitiveMember,
        sql: "select portal.record_sensitive_unlock_failure($1)",
        params: [f.folders.prayer],
      },
      "portal.record_upload": { as: f.staff, sql: "select portal.record_upload()" },
      "portal.reopen_plan": { as: f.admin, sql: "select portal.reopen_plan($1, 'Board asked for changes')", params: [f.ministries.prayer] },
      "portal.resolve_plan_comment": { as: f.lead, sql: "select portal.resolve_plan_comment($1, true)", params: [s.comment] },
      "portal.revoke_calendar_feed": { as: f.otherSuperAdmin, sql: "select portal.revoke_calendar_feed($1)", params: [f.staff] },
      "portal.rotate_calendar_feed": { as: f.staff, sql: "select portal.rotate_calendar_feed()" },
      "portal.save_plan_draft": {
        as: f.lead,
        sql: "select portal.save_plan_draft($1, '{\"a\":1}'::jsonb, $2)",
        params: [f.ministries.media, s.revision],
      },
      "portal.save_push_subscription": {
        as: f.staff,
        sql: "select portal.save_push_subscription($1, $2, $3, 'Mac')",
        params: ["https://fcm.googleapis.com/fcm/send/new-device", key, auth],
      },
      "portal.set_folder_sensitive": {
        as: f.otherSuperAdmin,
        sql: "select portal.set_folder_sensitive($1, true)",
        params: [f.folders.media],
      },
      "portal.set_ministry_writes_plan": {
        as: f.admin,
        sql: "select portal.set_ministry_writes_plan($1, false)",
        params: [f.ministries.media],
      },
      "portal.set_my_details": { as: f.staff, sql: "select portal.set_my_details('Celine', 3, 4, null)" },
      "portal.set_plan_approver": { as: f.otherSuperAdmin, sql: "select portal.set_plan_approver($1, true)", params: [f.leadership] },
      "portal.set_plan_dates": {
        as: f.admin,
        sql: "select portal.set_plan_dates('2027-02-01', '2027-03-01', '2027-04-01')",
      },
      "portal.set_push_pref": { as: f.staff, sql: "select portal.set_push_pref('updates', true)" },
      "portal.submit_plan": {
        as: f.lead,
        sql: "select portal.submit_plan($1, $2, '{\"a\":1}'::jsonb)",
        params: [f.ministries.media, s.revision],
      },
      "portal.touch_push_subscription": { as: f.staff, sql: "select portal.touch_push_subscription($1)", params: [mine] },
      "public.publish_word_draft": {
        as: f.admin,
        sql: "select public.publish_word_draft($1, 'Watch and pray', 'Body')",
        params: [s.draft],
      },
      "public.skip_word_draft": { as: f.admin, sql: "select public.skip_word_draft($1)", params: [s.draft] },
    };
  }

  it("every writing function authenticated can call is refused while viewing", async () => {
    const staged = await stage();
    const table = calls(staged);
    const catalogue = await writingFunctions();
    expect(catalogue.filter((r) => !r.path).map((r) => r.fn)).toEqual([]);
    const names = catalogue.map((r) => r.fn).filter((fn) => !VIEW_AS.includes(fn));
    // The catalogue and the test's list agree both ways, so a new writer fails here.
    expect(names.filter((fn) => !(fn in table) && !(fn in ALLOWED))).toEqual([]);
    expect(Object.keys(table).filter((fn) => !names.includes(fn))).toEqual([]);

    const notRefused: string[] = [];
    for (const fn of names.filter((n) => n in table)) {
      const call = table[fn];
      await startViewing(call.as);
      const outcome = await attempt(viewingClaims(), "authenticated", call.sql, call.params);
      if (!READ_ONLY.test(outcome.message ?? "")) notRefused.push(`${fn}: ${outcome.code ?? "ok"} ${outcome.message ?? ""}`);
    }
    expect(notRefused).toEqual([]);
  });

  it("guard: no definer function authenticated can call writes outside public and portal unchecked", async () => {
    const CHECKED: string[] = [];
    const { rows } = await db.query<{ fn: string; checked: boolean }>(
      `select n.nspname || '.' || p.proname as fn, p.prosrc like '%portal.is_viewing()%' as checked
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('portal', 'public') and p.prosecdef
          and has_function_privilege('authenticated', p.oid, 'execute')
          and p.prosrc ~* '(insert\\s+into|update|delete\\s+from)\\s+(storage|auth|realtime)\\.'
        order by 1`,
    );
    expect(rows.map((r) => r.fn)).toEqual(CHECKED);
    expect(rows.filter((r) => !r.checked)).toEqual([]);

    // sweep_forum_orphans, the one storage writer the plan expected, was dropped in
    // 20261215001200; its replacement only lists names, for service_role.
    const { rows: sweep } = await db.query<{ gone: boolean; auth: boolean; svc: boolean }>(
      `select to_regprocedure('portal.sweep_forum_orphans()') is null as gone,
              has_function_privilege('authenticated', 'portal.forum_orphan_paths()', 'execute') as auth,
              has_function_privilege('service_role', 'portal.forum_orphan_paths()', 'execute') as svc`,
    );
    expect(sweep[0]).toEqual({ gone: true, auth: false, svc: true });
  });
});

describe("storage and presence", () => {
  const files = () => `${f.folders.church}/view-as-probe.pdf`;
  const avatar = () => `${f.superAdmin}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp`;

  async function insertObject(claims: Claims, bucket: string, name: string): Promise<Outcome> {
    return attempt(
      claims,
      "authenticated",
      "insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3::uuid, $3)",
      [bucket, name, f.superAdmin],
    );
  }

  it("storage insert, update and delete are refused while viewing", async () => {
    // The same super admin, the same session, before viewing: allowed.
    const mine = { ...viewingClaims() };
    expect((await insertObject(mine, "portal-files", files())).code).toBeUndefined();
    expect((await insertObject(mine, "portal-avatars", avatar())).code).toBeUndefined();

    // Viewing as the admin, who could upload both: refused.
    await startViewing(f.admin);
    expect((await insertObject(viewingClaims(), "portal-files", files())).code).toBe("42501");
    expect((await insertObject(viewingClaims(), "portal-avatars", avatar())).code).toBe("42501");

    // Existing objects the super admin may delete: untouched while viewing.
    for (const [bucket, name] of [
      ["portal-files", files()],
      ["portal-avatars", avatar()],
    ]) {
      await db.query("insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3::uuid, $3)", [
        bucket,
        name,
        f.superAdmin,
      ]);
      const del = "delete from storage.objects where bucket_id = $1 and name = $2";
      const upd = "update storage.objects set metadata = '{}'::jsonb where bucket_id = $1 and name = $2";
      expect((await attempt(viewingClaims(), "authenticated", del, [bucket, name])).rows).toBe(0);
      expect((await attempt(viewingClaims(), "authenticated", upd, [bucket, name])).rows).toBe(0);
      await (await asUser(db, f.superAdmin, { aal: "aal2", sessionId: SESSION }))("select portal.end_view_as('exit')");
      expect((await attempt(viewingClaims(), "authenticated", del, [bucket, name])).rows).toBe(1);
      await startViewing(f.admin);
    }

    const { rows } = await db.query<{ policyname: string; cmd: string; permissive: string }>(
      `select policyname, cmd, permissive from pg_policies
        where schemaname = 'storage' and tablename = 'objects' and policyname like 'portal_view_as_%' order by 1`,
    );
    expect(rows).toEqual([
      { policyname: "portal_view_as_no_delete", cmd: "DELETE", permissive: "RESTRICTIVE" },
      { policyname: "portal_view_as_no_insert", cmd: "INSERT", permissive: "RESTRICTIVE" },
      { policyname: "portal_view_as_no_update", cmd: "UPDATE", permissive: "RESTRICTIVE" },
    ]);
  });

  it("presence insert is refused while viewing", async () => {
    async function presence(): Promise<Outcome> {
      let outcome: Outcome = { rows: 0 };
      await db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(viewingClaims())]);
        await tx.query("select set_config('realtime.topic', 'portal:online', true)");
        await tx.query("set local role authenticated");
        try {
          const r = await tx.query("insert into realtime.messages (topic, extension) values ('portal:online', 'presence')");
          outcome = { rows: r.affectedRows ?? 0 };
        } catch (error) {
          outcome = { code: (error as { code?: string }).code, rows: 0 };
        }
        await tx.rollback();
      });
      return outcome;
    }
    expect(await presence()).toEqual({ rows: 1 });
    await startViewing(f.staff);
    expect((await presence()).code).toBe("42501");
  });
});
