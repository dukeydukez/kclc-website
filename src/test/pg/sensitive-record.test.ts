import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb, defaultSessionId, type Query } from "./db";

// Sensitive folders, migrations 2 and 3 (20261225000200, 20261225000300): the
// access record as the key, storage tickets, the attempt limit, retention and
// the folder orphan listing.

type Status = "pending" | "approved" | "declined" | "suspended";
type ChurchRole = "super_admin" | "admin" | "leadership" | "staff";

const FAR = "2999-01-01";
const PAST = "2020-01-01";
const BUCKET = "portal-files";

let db: PGlite;

type Fixture = {
  altar: string;
  lead: string;
  team: string;
  staffOutsider: string;
  leadership: string;
  contentAdmin: string;
  superAdmin: string;
  superAdminPast: string;
  folder: string;
  emptyFolder: string;
  fileA: string;
  fileB: string;
  pathA: string;
  pathB: string;
};

let f: Fixture;

beforeEach(async () => {
  db = await createTestDb();
  f = await fixture();
});

afterEach(async () => {
  await db.close();
});

async function person(
  email: string,
  opts: { status?: Status; role?: ChurchRole; mfaFrom?: string } = {},
): Promise<string> {
  const role = opts.role ?? "staff";
  const privileged = role !== "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, opts.status ?? "approved", role, opts.mfaFrom ?? (privileged ? FAR : null)],
  );
  return rows[0].id;
}

async function file(folderId: string, name: string): Promise<{ id: string; path: string }> {
  const { rows } = await db.query<{ id: string; storage_path: string }>(
    `insert into public.files (folder_id, storage_path, name, size_bytes, mime)
     values ($1::uuid, $1::text || '/' || gen_random_uuid() || '-' || $2::text, $2::text, 10, 'application/pdf')
     returning id, storage_path`,
    [folderId, name],
  );
  await object(rows[0].storage_path);
  return { id: rows[0].id, path: rows[0].storage_path };
}

async function object(path: string, ownerId: string | null = null, hoursAgo = 0): Promise<void> {
  await db.query(
    "insert into storage.objects (bucket_id, name, owner_id, created_at) values ($1, $2, $3, now() - make_interval(hours => $4))",
    [BUCKET, path, ownerId, hoursAgo],
  );
}

async function fixture(): Promise<Fixture> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ('altar-call', 'Altar Call') returning id",
  );
  const altar = rows[0].id;
  const lead = await person("lead@kclc.test");
  const team = await person("team@kclc.test");
  const staffOutsider = await person("staff@kclc.test");
  const leadership = await person("leader@kclc.test", { role: "leadership" });
  const contentAdmin = await person("admin@kclc.test", { role: "admin" });
  const superAdmin = await person("super@kclc.test", { role: "super_admin" });
  const superAdminPast = await person("superpast@kclc.test", { role: "super_admin", mfaFrom: PAST });
  for (const [who, role] of [
    [lead, "lead"],
    [team, "team"],
  ] as const) {
    await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)", [
      altar,
      who,
      role,
    ]);
  }
  const folders = await db.query<{ id: string }>(
    `insert into public.folders (name, ministry_id, visibility)
     values ('Prayer requests', $1, 'ministry'), ('Empty locked', $1, 'ministry') returning id`,
    [altar],
  );
  const [folder, emptyFolder] = folders.rows.map((r) => r.id);
  const a = await file(folder, "names.pdf");
  const b = await file(folder, "needs.pdf");
  await db.query("update public.folders set sensitive = true where id = any($1::uuid[])", [[folder, emptyFolder]]);
  return {
    altar,
    lead,
    team,
    staffOutsider,
    leadership,
    contentAdmin,
    superAdmin,
    superAdminPast,
    folder,
    emptyFolder,
    fileA: a.id,
    fileB: b.id,
    pathA: a.path,
    pathB: b.path,
  };
}

async function unlock(profileId: string, folderId: string, minutesAgo = 1): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.sensitive_unlocks (profile_id, session_id, folder_id, unlocked_at)
     values ($1, $2, $3, now() - make_interval(mins => $4)) returning id`,
    [profileId, defaultSessionId(profileId), folderId, minutesAgo],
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

function aal2(userId: string): Promise<Query> {
  return asUser(db, userId, { aal: "aal2" });
}

const LOG = "select portal.log_sensitive_access($1::public.sensitive_access_kind, $2, $3, $4)";

function log(q: Query, kind: string, folder: string, fileId: string | null = null, path: string | null = null) {
  return q(LOG, [kind, folder, fileId, path]);
}

async function listFiles(q: Query, folder: string): Promise<string[]> {
  const rows = await q<{ name: string }>("select name from public.files where folder_id = $1 order by name", [folder]);
  return rows.map((r) => r.name);
}

async function canSelectObject(q: Query, path: string): Promise<boolean> {
  const rows = await q("select name from storage.objects where bucket_id = $1 and name = $2", [BUCKET, path]);
  return rows.length === 1;
}

async function fileTicket(q: Query, path: string): Promise<boolean> {
  return (await q<{ v: boolean }>("select portal.has_file_ticket($1) as v", [path]))[0].v;
}

async function ageRecord(minutes: number): Promise<void> {
  await db.query("update public.sensitive_access_log set at = now() - make_interval(mins => $1)", [minutes]);
}

describe("the record is the key", () => {
  it("a member with an unlock but no folder_open in it lists zero files", async () => {
    await unlock(f.team, f.folder);
    expect(await listFiles(await aal2(f.team), f.folder)).toEqual([]);
  });

  it("after log_sensitive_access('folder_open') they list both files", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    await log(q, "folder_open", f.folder);
    expect(await listFiles(q, f.folder)).toEqual(["names.pdf", "needs.pdf"]);
  });

  it("a folder_open from a previous unlock doesn't count", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    await log(q, "folder_open", f.folder);
    await db.query("delete from public.sensitive_unlocks");
    await unlock(f.team, f.folder);
    expect(await listFiles(q, f.folder)).toEqual([]);
  });

  it("three folder_open calls in one unlock leave one row", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    for (let i = 0; i < 3; i++) await log(q, "folder_open", f.folder);
    const { rows } = await db.query("select 1 from public.sensitive_access_log where kind = 'folder_open'");
    expect(rows).toHaveLength(1);
  });
});

describe("tickets", () => {
  it("storage select on a sensitive object fails with no ticket", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    await log(q, "folder_open", f.folder);
    expect(await canSelectObject(q, f.pathA)).toBe(false);
  });

  it("the file ticket (checked before the server signs) holds within 2 minutes of a download, and of a view; not at 3 minutes; not for another path; not from a previous unlock", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    await log(q, "download", f.folder, f.fileA);
    expect(await fileTicket(q, f.pathA)).toBe(true);
    expect(await fileTicket(q, f.pathB)).toBe(false);
    await ageRecord(3);
    expect(await fileTicket(q, f.pathA)).toBe(false);

    await log(q, "view", f.folder, f.fileB);
    await ageRecord(1);
    expect(await fileTicket(q, f.pathB)).toBe(true);
    // Security review M2: the member's own JWT never reads or signs the object.
    expect(await canSelectObject(q, f.pathB)).toBe(false);

    await db.query("delete from public.sensitive_unlocks");
    await unlock(f.team, f.folder);
    expect(await fileTicket(q, f.pathB)).toBe(false);
  });

  it("a delete ticket passes select only when no files row exists", async () => {
    await unlock(f.lead, f.folder);
    const q = await aal2(f.lead);
    await log(q, "delete", f.folder, f.fileA);
    expect(await canSelectObject(q, f.pathA)).toBe(false);
    await db.query("delete from public.files where id = $1", [f.fileA]);
    expect(await canSelectObject(q, f.pathA)).toBe(true);
  });

  it("an upload ticket passes storage select while no files row has the path, and stops passing once one does", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    const path = `${f.folder}/${crypto.randomUUID()}-new.pdf`;
    await object(path, f.team);
    expect(await canSelectObject(q, path)).toBe(false);
    await log(q, "upload", f.folder, null, path);
    expect(await canSelectObject(q, path)).toBe(true);
    await db.query(
      "insert into public.files (folder_id, storage_path, name, size_bytes, mime) values ($1, $2, 'new.pdf', 10, 'application/pdf')",
      [f.folder, path],
    );
    expect(await canSelectObject(q, path)).toBe(false);
  });

  it("storage delete fails without a delete ticket and passes with one (the lead's deleteFile removes the row and the object)", async () => {
    await unlock(f.lead, f.folder);
    const q = await aal2(f.lead);
    await log(q, "folder_open", f.folder);
    const removeObject = (path: string) =>
      q("delete from storage.objects where bucket_id = $1 and name = $2 returning name", [BUCKET, path]);

    // No ticket: fileB's row is gone (by a trusted writer), the object stays.
    await db.query("delete from public.files where id = $1", [f.fileB]);
    expect(await removeObject(f.pathB)).toHaveLength(0);

    // deleteFile: record, delete the row, then the object.
    await log(q, "delete", f.folder, f.fileA);
    expect(await q("delete from public.files where id = $1 returning id", [f.fileA])).toHaveLength(1);
    expect(await removeObject(f.pathA)).toHaveLength(1);
  });

  it("the uploader's abandonUpload removes the object with an upload ticket and not without", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    const path = `${f.folder}/${crypto.randomUUID()}-draft.pdf`;
    await object(path, f.team);
    const removeObject = () =>
      q("delete from storage.objects where bucket_id = $1 and name = $2 returning name", [BUCKET, path]);
    expect(await removeObject()).toHaveLength(0);
    await log(q, "upload", f.folder, null, path);
    expect(await removeObject()).toHaveLength(1);
  });

  it("guard: another person's ticket on the same path doesn't pass", async () => {
    await unlock(f.team, f.folder);
    await unlock(f.lead, f.folder);
    await log(await aal2(f.lead), "download", f.folder, f.fileA);
    expect(await fileTicket(await aal2(f.lead), f.pathA)).toBe(true);
    expect(await fileTicket(await aal2(f.team), f.pathA)).toBe(false);
  });

  it("a member can't get an upload ticket for another member's pending upload (42501) and can't read it", async () => {
    await unlock(f.team, f.folder);
    await unlock(f.lead, f.folder);
    const path = `${f.folder}/${crypto.randomUUID()}-pending.pdf`;
    await object(path, f.team);
    const lead = await aal2(f.lead);
    expect(await sqlState(log(lead, "upload", f.folder, null, path))).toBe("42501");
    expect(await canSelectObject(lead, path)).toBe(false);
    expect(
      await lead("delete from storage.objects where bucket_id = $1 and name = $2 returning name", [BUCKET, path]),
    ).toHaveLength(0);
    // The uploader still can.
    expect(await sqlState(log(await aal2(f.team), "upload", f.folder, null, path))).toBeUndefined();
  });

  it("guard: a non-sensitive folder's objects and forum objects are untouched by the sensitive storage policies", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Rotas', $1, 'ministry') returning id",
      [f.altar],
    );
    const open = await file(rows[0].id, "rota.pdf");
    expect(await canSelectObject(await aal2(f.team), open.path)).toBe(true);
  });
});

describe("log_sensitive_access", () => {
  it("refuses a non-member and an expired unlock with 42501", async () => {
    await unlock(f.staffOutsider, f.folder);
    expect(await sqlState(log(await aal2(f.staffOutsider), "folder_open", f.folder))).toBe("42501");
    await unlock(f.team, f.folder, 16);
    expect(await sqlState(log(await aal2(f.team), "folder_open", f.folder))).toBe("42501");
  });

  it("download takes the path from the files row and refuses a file from another folder with 22023", async () => {
    await unlock(f.team, f.folder);
    await unlock(f.team, f.emptyFolder);
    const q = await aal2(f.team);
    await log(q, "download", f.folder, f.fileA, `${f.folder}/forged.pdf`);
    const { rows } = await db.query<{ storage_path: string }>("select storage_path from public.sensitive_access_log");
    expect(rows).toEqual([{ storage_path: f.pathA }]);
    expect(await sqlState(log(q, "download", f.emptyFolder, f.fileA))).toBe("22023");
    expect(await sqlState(log(q, "view", f.folder, null))).toBe("22023");
  });

  it("delete raises 42501 for a team member and works for the lead", async () => {
    await unlock(f.team, f.folder);
    await unlock(f.lead, f.folder);
    expect(await sqlState(log(await aal2(f.team), "delete", f.folder, f.fileA))).toBe("42501");
    expect(await sqlState(log(await aal2(f.lead), "delete", f.folder, f.fileA))).toBeUndefined();
  });

  it("upload refuses a path outside the folder and a path that already has a files row with 22023", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    for (const path of [`${f.emptyFolder}/x.pdf`, `forum/${f.folder}/x.pdf`, `${f.folder}/a/b.pdf`, null, f.pathA]) {
      expect(await sqlState(log(q, "upload", f.folder, null, path)), String(path)).toBe("22023");
    }
    expect(await sqlState(log(q, "upload", f.folder, null, `${f.folder}/${crypto.randomUUID()}-ok.pdf`))).toBeUndefined();
  });

  it("refuses unlock_attempt, unlock_failed, unlock and lock kinds with 22023", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    for (const kind of ["unlock_attempt", "unlock_failed", "unlock", "lock"]) {
      expect(await sqlState(log(q, kind, f.folder)), kind).toBe("22023");
    }
  });

  it("stamps unlock_id and snapshots actor, folder and file names", async () => {
    const u = await unlock(f.team, f.folder);
    await log(await aal2(f.team), "download", f.folder, f.fileA);
    const { rows } = await db.query(
      "select kind::text, actor_id, actor_name, unlock_id, folder_id, folder_name, file_id, file_name from public.sensitive_access_log",
    );
    expect(rows).toEqual([
      {
        kind: "download",
        actor_id: f.team,
        actor_name: "team",
        unlock_id: u,
        folder_id: f.folder,
        folder_name: "Prayer requests",
        file_id: f.fileA,
        file_name: "names.pdf",
      },
    ]);
  });
});

describe("throttle", () => {
  const BEGIN = "select portal.begin_sensitive_unlock_attempt($1) as v";

  it("begin_sensitive_unlock_attempt returns true five times, then false", async () => {
    const q = await aal2(f.team);
    // Failures and other people's attempts don't count toward the limit.
    await q("select portal.record_sensitive_unlock_failure($1)", [f.folder]);
    await (await aal2(f.lead))(BEGIN, [f.folder]);
    const results: boolean[] = [];
    for (let i = 0; i < 6; i++) results.push((await q<{ v: boolean }>(BEGIN, [f.folder]))[0].v);
    expect(results).toEqual([true, true, true, true, true, false]);
    const { rows } = await db.query(
      "select 1 from public.sensitive_access_log where kind = 'unlock_attempt' and actor_id = $1",
      [f.team],
    );
    expect(rows).toHaveLength(5);
  });

  it("attempts older than 15 minutes stop counting", async () => {
    const q = await aal2(f.team);
    for (let i = 0; i < 5; i++) await q(BEGIN, [f.folder]);
    await ageRecord(16);
    expect((await q<{ v: boolean }>(BEGIN, [f.folder]))[0].v).toBe(true);
  });

  it("begin_sensitive_unlock_attempt refuses a non-member with 42501", async () => {
    expect(await sqlState((await aal2(f.staffOutsider))(BEGIN, [f.folder]))).toBe("42501");
  });

  it("guard: two transactions racing at four attempts can't both insert (PGlite holds one session, so this checks pg_advisory_xact_lock comes before the guarded insert)", async () => {
    const { rows } = await db.query<{ src: string; volatile: string }>(
      "select prosrc as src, provolatile as volatile from pg_proc where proname = 'begin_sensitive_unlock_attempt'",
    );
    const src = rows[0].src;
    const lock = src.indexOf("pg_advisory_xact_lock");
    expect(lock).toBeGreaterThan(-1);
    expect(src.indexOf("insert into public.sensitive_access_log")).toBeGreaterThan(lock);
    expect(rows[0].volatile).toBe("v");
  });

  it("record_sensitive_unlock_failure writes unlock_failed for a member's pending attempt and raises 42501 for a non-member", async () => {
    const team = await aal2(f.team);
    await team(BEGIN, [f.folder]);
    await team("select portal.record_sensitive_unlock_failure($1)", [f.folder]);
    const { rows } = await db.query<{ kind: string; actor_id: string }>(
      "select kind::text, actor_id from public.sensitive_access_log order by id",
    );
    expect(rows).toEqual([
      { kind: "unlock_attempt", actor_id: f.team },
      { kind: "unlock_failed", actor_id: f.team },
    ]);
    expect(
      await sqlState((await aal2(f.staffOutsider))("select portal.record_sensitive_unlock_failure($1)", [f.folder])),
    ).toBe("42501");
  });

  it("guard: the record-writing functions are volatile", async () => {
    const { rows } = await db.query<{ proname: string; provolatile: string }>(
      `select proname, provolatile from pg_proc
        where proname in ('log_sensitive_access', 'begin_sensitive_unlock_attempt', 'record_sensitive_unlock_failure')
        order by proname`,
    );
    expect(rows.map((r) => r.provolatile)).toEqual(["v", "v", "v"]);
  });
});

describe("record access", () => {
  it("authenticated insert, update and delete on sensitive_access_log are refused", async () => {
    await unlock(f.team, f.folder);
    await log(await aal2(f.team), "folder_open", f.folder);
    const q = await aal2(f.superAdmin);
    expect(
      await sqlState(
        q(
          "insert into public.sensitive_access_log (actor_name, kind, folder_name) values ('x', 'folder_open', 'y')",
        ),
      ),
    ).toBe("42501");
    expect(await sqlState(q("update public.sensitive_access_log set actor_name = 'x'"))).toBe("42501");
    expect(await sqlState(q("delete from public.sensitive_access_log"))).toBe("42501");
  });

  it("a content admin and leadership read zero rows; a super admin at aal2 reads them; a super admin at aal1 past their date reads none", async () => {
    await unlock(f.team, f.folder);
    await log(await aal2(f.team), "folder_open", f.folder);
    const read = async (q: Query) => (await q("select id from public.sensitive_access_log")).length;
    expect(await read(await aal2(f.contentAdmin))).toBe(0);
    expect(await read(await aal2(f.leadership))).toBe(0);
    expect(await read(await aal2(f.team))).toBe(0);
    expect(await read(await aal2(f.superAdmin))).toBe(1);
    expect(await read(await asUser(db, f.superAdminPast, { aal: "aal1" }))).toBe(0);
  });
});

describe("grant and lock rows", () => {
  it("grant_sensitive_unlock writes an unlock row; lock_my_sensitive_folders writes a lock row per ended unlock", async () => {
    const svc = await asService(db);
    const { rows: factors } = await db.query<{ id: string }>(
      "insert into auth.mfa_factors (user_id, factor_type, status, created_at) values ($1, 'totp', 'verified', now() - interval '2 days') returning id",
      [f.team],
    );
    await db.query(
      `insert into portal.mfa_factor_ledger (factor_id, user_id, factor_type, enrolled_at, first_verified_at, source)
       select id, user_id, factor_type, created_at, created_at, 'backfill' from auth.mfa_factors where id = $1 and status = 'verified'`,
      [factors[0].id],
    );
    const [{ id }] = await svc<{ id: string }>("select portal.grant_sensitive_unlock($1, $2, $3, $4) as id", [
      f.team,
      defaultSessionId(f.team),
      f.folder,
      factors[0].id,
    ]);
    const { rows: unlocks } = await db.query(
      "select kind::text, actor_id, actor_name, unlock_id, folder_name from public.sensitive_access_log",
    );
    expect(unlocks).toEqual([
      { kind: "unlock", actor_id: f.team, actor_name: "team", unlock_id: id, folder_name: "Prayer requests" },
    ]);

    const second = await unlock(f.team, f.emptyFolder);
    await unlock(f.team, f.folder, 30); // already expired: nothing to end
    await (await aal2(f.team))("select portal.lock_my_sensitive_folders()");
    const { rows: locks } = await db.query<{ unlock_id: string; folder_id: string }>(
      "select unlock_id, folder_id from public.sensitive_access_log where kind = 'lock' order by folder_name",
    );
    expect(locks).toEqual([
      { unlock_id: second, folder_id: f.emptyFolder },
      { unlock_id: id, folder_id: f.folder },
    ]);
    const { rows: left } = await db.query("select 1 from public.sensitive_unlocks");
    expect(left).toHaveLength(0);
  });
});

describe("retention", () => {
  it("prune_sensitive_access_log deletes record rows older than 24 months and unlock rows older than a day; authenticated can't execute it", async () => {
    await db.query(
      `insert into public.sensitive_access_log (at, actor_id, actor_name, kind, folder_id, folder_name)
       values (now() - interval '25 months', $1, 'team', 'folder_open', $2, 'Prayer requests'),
              (now() - interval '23 months', $1, 'team', 'download', $2, 'Prayer requests')`,
      [f.team, f.folder],
    );
    await unlock(f.team, f.folder, 60 * 25);
    const keep = await unlock(f.team, f.emptyFolder, 60 * 23);

    expect(await sqlState((await aal2(f.superAdmin))("select portal.prune_sensitive_access_log()"))).toBe("42501");

    const [{ n }] = await (await asService(db))<{ n: number }>("select portal.prune_sensitive_access_log() as n");
    expect(n).toBe(2);
    const { rows: record } = await db.query<{ kind: string }>("select kind::text from public.sensitive_access_log");
    expect(record).toEqual([{ kind: "download" }]);
    const { rows: unlocks } = await db.query<{ id: string }>("select id from public.sensitive_unlocks");
    expect(unlocks).toEqual([{ id: keep }]);
  });
});

describe("folder orphan listing", () => {
  it("folder_orphan_paths lists sensitive-folder objects with no files row older than 3 hours, not normal folders' orphans, and only to service_role", async () => {
    const stale = `${f.folder}/${crypto.randomUUID()}-stale.pdf`;
    const fresh = `${f.folder}/${crypto.randomUUID()}-fresh.pdf`;
    await object(stale, f.team, 4);
    await object(fresh, f.team, 1);
    await object(`forum/${crypto.randomUUID()}/x.pdf`, f.team, 4);
    // A normal folder's stale orphan stays (SECURITY-PLAN: normal orphans are swept by hand monthly).
    const { rows: normal } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Rotas', $1, 'ministry') returning id",
      [f.altar],
    );
    await object(`${normal[0].id}/${crypto.randomUUID()}-old.pdf`, f.team, 4);
    await db.query("update storage.objects set created_at = now() - interval '4 hours' where name = $1", [f.pathA]);

    const rows = await (await asService(db))<{ p: string }>("select portal.folder_orphan_paths() as p");
    expect(rows.map((r) => r.p)).toEqual([stale]);
    expect(await sqlState((await aal2(f.superAdmin))("select portal.folder_orphan_paths()"))).toBe("42501");
  });
});

describe("sweep race", () => {
  it("a files row can't be added in a sensitive folder for an object older than the 150-minute finish limit, so a listed orphan never gains a row", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    const insert = (path: string) =>
      q(
        `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
         values ($1, $2, 'late.pdf', 10, 'application/pdf', $3)`,
        [f.folder, path, f.team],
      );
    const stale = `${f.folder}/${crypto.randomUUID()}-late.pdf`;
    await object(stale, f.team, 3);
    expect(await sqlState(insert(stale))).toBe("42501");
    const fresh = `${f.folder}/${crypto.randomUUID()}-ontime.pdf`;
    await object(fresh, f.team, 2);
    expect(await sqlState(insert(fresh))).toBeUndefined();
  });

  it("guard: a normal folder still takes a files row for an old object", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Rotas', $1, 'ministry') returning id",
      [f.altar],
    );
    const path = `${rows[0].id}/${crypto.randomUUID()}-old.pdf`;
    await object(path, f.team, 5);
    const q = await aal2(f.team);
    expect(
      await sqlState(
        q(
          `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
           values ($1, $2, 'old.pdf', 10, 'application/pdf', $3)`,
          [rows[0].id, path, f.team],
        ),
      ),
    ).toBeUndefined();
  });
});

describe("guards", () => {
  it("guard: the only triggers on files and folders are the existing audit triggers plus guard_folder_sensitive", async () => {
    const { rows } = await db.query<{ tbl: string; tgname: string }>(
      `select tgrelid::regclass::text as tbl, tgname from pg_trigger
        where not tgisinternal and tgrelid in ('public.files'::regclass, 'public.folders'::regclass)
        order by 1, 2`,
    );
    // refuse_while_viewing (20261227000300) is on every table and only refuses writes.
    expect(rows).toEqual([
      { tbl: "files", tgname: "audit_file_delete" },
      { tbl: "files", tgname: "refuse_while_viewing" },
      { tbl: "folders", tgname: "guard_folder_sensitive" },
      { tbl: "folders", tgname: "refuse_while_viewing" },
    ]);
  });

  it("guard: portal.search_portal's source mentions neither files nor folders", async () => {
    const { rows } = await db.query<{ src: string }>(
      "select prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'portal' and p.proname = 'search_portal'",
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const { src } of rows) expect(src).not.toMatch(/\b(files|folders)\b/i);
  });

  it("the %sensitive% policies are exactly the eleven in the spec", async () => {
    const { rows } = await db.query<{ polname: string }>(
      "select polname from pg_policy where polname like '%sensitive%' order by polname",
    );
    expect(rows.map((r) => r.polname)).toEqual([
      "files_sensitive_delete",
      "files_sensitive_insert",
      "files_sensitive_select",
      "folders_sensitive_delete",
      "folders_sensitive_select",
      "folders_sensitive_write",
      "portal_files_sensitive_delete",
      "portal_files_sensitive_insert",
      "portal_files_sensitive_select",
      "sensitive_access_log_mfa_gate",
      "sensitive_access_log_select",
    ]);
  });
});
