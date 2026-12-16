import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb, defaultSessionId, type Query } from "./db";

// Sensitive folders, security fix wave (December 16, 2026 security review H1,
// M1, M2, M3 and the final code review's sign-out and attempt-limit items),
// against migrations 20261225000100 and 20261225000200.

type ChurchRole = "super_admin" | "admin" | "leadership" | "staff";

const FAR = "2999-01-01";
const BUCKET = "portal-files";
const OTHER_SESSION = "00000000-0000-4000-8000-000000000099";
const GRANT = "select portal.grant_sensitive_unlock($1, $2, $3, $4) as id";
const BEGIN = "select portal.begin_sensitive_unlock_attempt($1) as v";
const LOG = "select portal.log_sensitive_access($1::public.sensitive_access_kind, $2, $3, $4)";

let db: PGlite;

type Fixture = {
  altar: string;
  lead: string;
  team: string;
  outsider: string;
  contentAdmin: string;
  superAdmin: string;
  folder: string;
  plainFolder: string;
  fileA: string;
  pathA: string;
};

let f: Fixture;

beforeEach(async () => {
  db = await createTestDb();
  f = await fixture();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, role: ChurchRole = "staff"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = 'approved', church_role = $2::church_role, mfa_required_from = $3::date where id = $1",
    [rows[0].id, role, role === "staff" ? null : FAR],
  );
  return rows[0].id;
}

/** A two-step factor enrolled `hoursAgo` hours ago. */
async function factor(
  userId: string,
  hoursAgo: number,
  opts: { status?: string; type?: string } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.mfa_factors (user_id, factor_type, status, created_at)
     values ($1, $2, $3, now() - make_interval(hours => $4)) returning id`,
    [userId, opts.type ?? "totp", opts.status ?? "verified", hoursAgo],
  );
  // The ledger (20261226000100) holds the verified time; here it matches created_at.
  await db.query(
    `insert into portal.mfa_factor_ledger (factor_id, user_id, factor_type, enrolled_at, first_verified_at, source)
     select id, user_id, factor_type, created_at, created_at, 'backfill' from auth.mfa_factors where id = $1 and status = 'verified'`,
    [rows[0].id],
  );
  return rows[0].id;
}

async function fixture(): Promise<Fixture> {
  const ministries = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ('altar-call', 'Altar Call'), ('hospitality', 'Hospitality') returning id",
  );
  const [altar, hospitality] = ministries.rows.map((r) => r.id);
  const lead = await person("lead@kclc.test");
  const team = await person("team@kclc.test");
  const outsider = await person("outsider@kclc.test");
  const contentAdmin = await person("admin@kclc.test", "admin");
  const superAdmin = await person("super@kclc.test", "super_admin");
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'lead'), ($1, $3, 'team')",
    [altar, lead, team],
  );
  const folders = await db.query<{ id: string }>(
    `insert into public.folders (name, ministry_id, visibility)
     values ('Prayer requests', $1, 'ministry'), ('Rotas', $2, 'ministry') returning id`,
    [altar, hospitality],
  );
  const [folder, plainFolder] = folders.rows.map((r) => r.id);
  const { rows } = await db.query<{ id: string; storage_path: string }>(
    `insert into public.files (folder_id, storage_path, name, size_bytes, mime)
     values ($1::uuid, $1::text || '/' || gen_random_uuid() || '-names.pdf', 'names.pdf', 10, 'application/pdf')
     returning id, storage_path`,
    [folder],
  );
  await db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, rows[0].storage_path]);
  await db.query("update public.folders set sensitive = true where id = $1", [folder]);
  return { altar, lead, team, outsider, contentAdmin, superAdmin, folder, plainFolder, fileA: rows[0].id, pathA: rows[0].storage_path };
}

async function unlock(profileId: string, folderId: string, opts: { minutesAgo?: number; sessionId?: string } = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.sensitive_unlocks (profile_id, session_id, folder_id, unlocked_at)
     values ($1, $2, $3, now() - make_interval(mins => $4)) returning id`,
    [profileId, opts.sessionId ?? defaultSessionId(profileId), folderId, opts.minutesAgo ?? 1],
  );
  return rows[0].id;
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

const aal2 = (userId: string, sessionId?: string) => asUser(db, userId, { aal: "aal2", sessionId });
const aal1 = (userId: string) => asUser(db, userId, { aal: "aal1" });

async function kinds(actor?: string): Promise<string[]> {
  const { rows } = await db.query<{ kind: string }>(
    `select kind::text from public.sensitive_access_log where $1::uuid is null or actor_id = $1 order by id`,
    [actor ?? null],
  );
  return rows.map((r) => r.kind);
}

async function grant(profile: string, factorId: string | null, session = defaultSessionId(profile)): Promise<string | null> {
  const rows = await (await asService(db))<{ id: string | null }>(GRANT, [profile, session, f.folder, factorId]);
  return rows[0].id;
}

describe("H1: the unlock takes only the account's single, settled TOTP factor", () => {
  it("grants with the one verified TOTP factor enrolled more than 24 hours ago", async () => {
    const id = await factor(f.team, 25);
    expect(await grant(f.team, id)).toMatch(/^[0-9a-f-]{36}$/);
    expect(await kinds(f.team)).toEqual(["unlock"]);
  });

  it("refuses a factor enrolled less than 24 hours ago: no unlock, and the record shows a refused attempt", async () => {
    const id = await factor(f.team, 23);
    expect(await grant(f.team, id)).toBeNull();
    const { rows } = await db.query("select 1 from public.sensitive_unlocks");
    expect(rows).toHaveLength(0);
    expect(await kinds(f.team)).toEqual(["unlock_refused"]);
  });

  it("refuses when the account has a second verified factor, even an old one", async () => {
    const id = await factor(f.team, 100);
    await factor(f.team, 50);
    expect(await grant(f.team, id)).toBeNull();
    expect(await kinds(f.team)).toEqual(["unlock_refused"]);
  });

  it("an unverified factor beside the settled one doesn't count", async () => {
    const id = await factor(f.team, 100);
    await factor(f.team, 1, { status: "unverified" });
    expect(await grant(f.team, id)).not.toBeNull();
  });

  it("refuses a factor id that isn't the one verified, isn't the caller's, isn't TOTP, or is missing", async () => {
    const mine = await factor(f.team, 100);
    const theirs = await factor(f.lead, 100);
    expect(await grant(f.team, theirs)).toBeNull();
    expect(await grant(f.team, crypto.randomUUID())).toBeNull();
    expect(await grant(f.team, null)).toBeNull();
    await db.query("update auth.mfa_factors set factor_type = 'webauthn' where id = $1", [mine]);
    expect(await grant(f.team, mine)).toBeNull();
    expect(await kinds(f.team)).toEqual(["unlock_refused", "unlock_refused", "unlock_refused", "unlock_refused"]);
  });

  it("a non-member is still refused with 42501 before the factor is looked at, and writes nothing", async () => {
    const id = await factor(f.outsider, 100);
    const svc = await asService(db);
    expect(await sqlState(svc(GRANT, [f.outsider, OTHER_SESSION, f.folder, id]))).toBe("42501");
    expect(await kinds()).toEqual([]);
  });

  it("only the four-argument grant exists, and only service_role can run it", async () => {
    const { rows } = await db.query<{ sig: string }>(
      "select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'portal' and p.proname = 'grant_sensitive_unlock'",
    );
    expect(rows.map((r) => r.sig)).toEqual(["portal.grant_sensitive_unlock(uuid,uuid,uuid,uuid)"]);
    const { rows: privs } = await db.query<{ authed: boolean; service: boolean }>(
      `select has_function_privilege('authenticated', 'portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid)', 'execute') as authed,
              has_function_privilege('service_role', 'portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid)', 'execute') as service`,
    );
    expect(privs[0]).toEqual({ authed: false, service: true });
  });
});

describe("M1: super-admin paths on sensitive data need aal2, whatever the two-step date", () => {
  it("can_manage_sensitive is true only for a super admin at aal2", async () => {
    const check = async (q: Query) => (await q<{ v: boolean }>("select portal.can_manage_sensitive() as v"))[0].v;
    expect(await check(await aal2(f.superAdmin))).toBe(true);
    expect(await check(await aal1(f.superAdmin))).toBe(false);
    expect(await check(await aal2(f.contentAdmin))).toBe(false);
  });

  it("a super admin at aal1 in the grace window reads none of the record; at aal2 they read it", async () => {
    await unlock(f.team, f.folder);
    await (await aal2(f.team))(LOG, ["folder_open", f.folder, null, null]);
    expect(await (await aal1(f.superAdmin))("select id from public.sensitive_access_log")).toHaveLength(0);
    expect(await (await aal2(f.superAdmin))("select id from public.sensitive_access_log")).toHaveLength(1);
  });

  it("a super admin at aal1 can't flip the Sensitive switch", async () => {
    const sql = "select portal.set_folder_sensitive($1, $2)";
    expect(await sqlState((await aal1(f.superAdmin))(sql, [f.folder, false]))).toBe("42501");
    expect(await sqlState((await aal1(f.superAdmin))(sql, [f.plainFolder, true]))).toBe("42501");
    expect(await sqlState((await aal2(f.superAdmin))(sql, [f.plainFolder, true]))).toBeUndefined();
  });

  it("a super admin at aal1 can't change a sensitive ministry's members; at aal2 they can", async () => {
    const add = "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')";
    expect(await sqlState((await aal1(f.superAdmin))(add, [f.altar, f.outsider]))).toBe("42501");
    expect(
      await sqlState((await aal1(f.superAdmin))("delete from public.ministry_members where profile_id = $1", [f.team])),
    ).toBe("42501");
    expect(await sqlState((await aal2(f.superAdmin))(add, [f.altar, f.outsider]))).toBeUndefined();
  });

  it("a super admin at aal1 can't delete a sensitive folder (the guard refuses before RLS)", async () => {
    await db.query("delete from public.files");
    const del = (q: Query) => q("delete from public.folders where id = $1 returning id", [f.folder]);
    expect(await sqlState(del(await aal1(f.superAdmin)))).toBe("42501");
    expect(await del(await aal2(f.superAdmin))).toHaveLength(1);
  });
});

describe("M2: members can't sign or read sensitive objects through Storage", () => {
  it("a fresh view or download ticket no longer opens storage select for the member", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    await q(LOG, ["download", f.folder, f.fileA, null]);
    await q(LOG, ["view", f.folder, f.fileA, null]);
    expect(await q("select name from storage.objects where bucket_id = $1 and name = $2", [BUCKET, f.pathA])).toHaveLength(0);
  });

  it("has_file_ticket: a view or download by the caller in this unlock within 2 minutes; not an upload ticket, not someone else's, not after 2 minutes", async () => {
    const ticket = async (q: Query, path: string) =>
      (await q<{ v: boolean }>("select portal.has_file_ticket($1) as v", [path]))[0].v;
    await unlock(f.team, f.folder);
    await unlock(f.lead, f.folder);
    const team = await aal2(f.team);
    expect(await ticket(team, f.pathA)).toBe(false);
    await team(LOG, ["download", f.folder, f.fileA, null]);
    expect(await ticket(team, f.pathA)).toBe(true);
    expect(await ticket(await aal2(f.lead), f.pathA)).toBe(false);
    await db.query("update public.sensitive_access_log set at = now() - interval '3 minutes'");
    expect(await ticket(team, f.pathA)).toBe(false);

    const path = `${f.folder}/${crypto.randomUUID()}-new.pdf`;
    await db.query("insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)", [BUCKET, path, f.team]);
    await team(LOG, ["upload", f.folder, null, path]);
    expect(await ticket(team, path)).toBe(false);
  });

  it("has_file_ticket is false once the unlock has ended", async () => {
    await unlock(f.team, f.folder);
    const team = await aal2(f.team);
    await team(LOG, ["view", f.folder, f.fileA, null]);
    await db.query("delete from public.sensitive_unlocks");
    expect((await team<{ v: boolean }>("select portal.has_file_ticket($1) as v", [f.pathA]))[0].v).toBe(false);
  });
});

describe("M3: the record can't be flooded", () => {
  it("refuses view, download, upload and delete rows past 200 in one unlock with 54000", async () => {
    const u = await unlock(f.team, f.folder);
    await db.query(
      `insert into public.sensitive_access_log (actor_id, actor_name, kind, unlock_id, folder_id, folder_name)
       select $1, 'team', 'view', $2, $3, 'Prayer requests' from generate_series(1, 199)`,
      [f.team, u, f.folder],
    );
    const q = await aal2(f.team);
    expect(await sqlState(q(LOG, ["download", f.folder, f.fileA, null]))).toBeUndefined();
    expect(await sqlState(q(LOG, ["download", f.folder, f.fileA, null]))).toBe("54000");
    // A new unlock starts a fresh count.
    await db.query("delete from public.sensitive_unlocks");
    await unlock(f.team, f.folder);
    expect(await sqlState(q(LOG, ["download", f.folder, f.fileA, null]))).toBeUndefined();
  });

  it("guard: the cap takes the same per-person advisory lock before counting", async () => {
    const { rows } = await db.query<{ src: string }>("select prosrc as src from pg_proc where proname = 'log_sensitive_access'");
    const src = rows[0].src;
    expect(src.indexOf("pg_advisory_xact_lock")).toBeGreaterThan(-1);
    expect(src.indexOf("pg_advisory_xact_lock")).toBeLessThan(src.indexOf("insert into public.sensitive_access_log"));
  });

  it("refuses an upload path longer than 1,100 characters with 22023", async () => {
    await unlock(f.team, f.folder);
    const long = `${f.folder}/${crypto.randomUUID()}-${"a".repeat(1100)}.pdf`;
    expect(await sqlState((await aal2(f.team))(LOG, ["upload", f.folder, null, long]))).toBe("22023");
  });

  it("record_sensitive_unlock_failure writes only against a pending attempt, once", async () => {
    const q = await aal2(f.team);
    const fail = () => q("select portal.record_sensitive_unlock_failure($1)", [f.folder]);
    await fail();
    expect(await kinds(f.team)).toEqual([]);
    await q(BEGIN, [f.folder]);
    await fail();
    await fail();
    expect(await kinds(f.team)).toEqual(["unlock_attempt", "unlock_failed"]);
  });

  it("sensitive_actor_emails gives a super admin at aal2 the sign-in email of each person in the record, and nobody else anything", async () => {
    await unlock(f.team, f.folder);
    await (await aal2(f.team))(LOG, ["folder_open", f.folder, null, null]);
    await db.query("update public.profiles set full_name = 'Pastor X' where id = $1", [f.team]);
    const sql = "select id, email from portal.sensitive_actor_emails($1::uuid[]) order by email";
    expect(await (await aal2(f.superAdmin))(sql, [[f.team, f.lead]])).toEqual([{ id: f.team, email: "team@kclc.test" }]);
    expect(await (await aal1(f.superAdmin))(sql, [[f.team]])).toEqual([]);
    expect(await (await aal2(f.contentAdmin))(sql, [[f.team]])).toEqual([]);
    expect(await (await aal2(f.team))(sql, [[f.team]])).toEqual([]);
  });
});

describe("attempt limit: successful unlocks don't count toward five", () => {
  it("five attempts that each ended in an unlock leave the next attempt open", async () => {
    const id = await factor(f.team, 100);
    const q = await aal2(f.team);
    for (let i = 0; i < 5; i++) {
      expect((await q<{ v: boolean }>(BEGIN, [f.folder]))[0].v).toBe(true);
      expect(await grant(f.team, id)).not.toBeNull();
    }
    expect((await q<{ v: boolean }>(BEGIN, [f.folder]))[0].v).toBe(true);
  });

  it("wrong codes, refusals and attempts left pending still count", async () => {
    await factor(f.team, 1);
    const q = await aal2(f.team);
    await q(BEGIN, [f.folder]);
    await q("select portal.record_sensitive_unlock_failure($1)", [f.folder]);
    await q(BEGIN, [f.folder]);
    expect(await grant(f.team, null)).toBeNull();
    for (let i = 0; i < 3; i++) await q(BEGIN, [f.folder]);
    expect((await q<{ v: boolean }>(BEGIN, [f.folder]))[0].v).toBe(false);
  });
});

describe("sign-out locks this session only", () => {
  it("lock_my_session_sensitive_folders ends the caller's unlocks on this session, records a lock for each, and leaves other sessions and people alone", async () => {
    const here = await unlock(f.team, f.folder);
    const elsewhere = await unlock(f.team, f.folder, { sessionId: OTHER_SESSION });
    const lead = await unlock(f.lead, f.folder);
    await (await aal2(f.team))("select portal.lock_my_session_sensitive_folders()");
    const { rows } = await db.query<{ id: string }>("select id from public.sensitive_unlocks order by id");
    expect(rows.map((r) => r.id).sort()).toEqual([elsewhere, lead].sort());
    const { rows: locks } = await db.query<{ unlock_id: string }>(
      "select unlock_id from public.sensitive_access_log where kind = 'lock'",
    );
    expect(locks).toEqual([{ unlock_id: here }]);
  });

  it("is executable by authenticated and does nothing without a session claim", async () => {
    await unlock(f.team, f.folder);
    const q = await asUser(db, f.team, { aal: "aal2", sessionId: "not-a-uuid" });
    await q("select portal.lock_my_session_sensitive_folders()");
    expect((await db.query("select 1 from public.sensitive_unlocks")).rows).toHaveLength(1);
  });
});
