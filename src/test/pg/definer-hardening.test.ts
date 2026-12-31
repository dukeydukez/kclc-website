import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb, defaultSessionId, type Query } from "./db";

// Migration 20261231000100: the four LOW findings from the definer review.
// L1 existence oracles (file_row_exists, upload_too_old, folder_is_sensitive,
// ministry_has_sensitive_folder), L2 admins naming themselves plan approver,
// L3 admin audit rows written through RPC, L4 plan dates admin-only.

type Status = "pending" | "approved" | "suspended";
type ChurchRole = "super_admin" | "admin" | "leadership" | "staff";

const FAR = "2999-01-01";
const BUCKET = "portal-files";
const NOWHERE = "00000000-0000-4000-8000-0000000000aa";

let db: PGlite;

type Fixture = {
  altar: string;
  hospitality: string;
  lead: string;
  team: string;
  staffOutsider: string;
  leadership: string;
  contentAdmin: string;
  superAdmin: string;
  pending: string;
  suspended: string;
  hospitalityMember: string;
  folder: string;
  filePath: string;
  hospitalityFolder: string;
};

let f: Fixture;

beforeEach(async () => {
  db = await createTestDb();
  f = await fixture();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, opts: { status?: Status; role?: ChurchRole } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, opts.status ?? "approved", role, role === "staff" ? null : FAR],
  );
  return rows[0].id;
}

async function ministry(slug: string, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ($1, $2) returning id", [slug, name]);
  return rows[0].id;
}

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)", [ministryId, profileId, role]);
}

async function folder(ministryId: string, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.folders (name, ministry_id, visibility) values ($1, $2, 'ministry') returning id",
    [name, ministryId],
  );
  return rows[0].id;
}

async function fixture(): Promise<Fixture> {
  const altar = await ministry("altar-call", "Altar Call");
  const hospitality = await ministry("hospitality", "Hospitality");
  const lead = await person("lead@kclc.test");
  const team = await person("team@kclc.test");
  const staffOutsider = await person("staff@kclc.test");
  const leadership = await person("leader@kclc.test", { role: "leadership" });
  const contentAdmin = await person("admin@kclc.test", { role: "admin" });
  const superAdmin = await person("super@kclc.test", { role: "super_admin" });
  const pending = await person("pending@kclc.test", { status: "pending" });
  const suspended = await person("suspended@kclc.test", { status: "suspended" });
  const hospitalityMember = await person("host@kclc.test");
  await join(altar, lead, "lead");
  await join(altar, team, "team");
  await join(altar, pending, "team");
  await join(altar, suspended, "team");
  await join(hospitality, hospitalityMember, "lead");

  const sensitiveFolder = await folder(altar, "Prayer requests");
  const hospitalityFolder = await folder(hospitality, "Rotas");
  const filePath = `${sensitiveFolder}/${crypto.randomUUID()}-names.pdf`;
  await db.query(
    "insert into public.files (folder_id, storage_path, name, size_bytes, mime) values ($1, $2, 'names.pdf', 10, 'application/pdf')",
    [sensitiveFolder, filePath],
  );
  await db.query("update public.folders set sensitive = true where id = $1", [sensitiveFolder]);
  return {
    altar,
    hospitality,
    lead,
    team,
    staffOutsider,
    leadership,
    contentAdmin,
    superAdmin,
    pending,
    suspended,
    hospitalityMember,
    folder: sensitiveFolder,
    filePath,
    hospitalityFolder,
  };
}

async function one(q: Query, expr: string, params: unknown[] = []): Promise<unknown> {
  const rows = await q<{ v: unknown }>(`select ${expr} as v`, params);
  return rows[0].v;
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

const aal2 = (who: string) => asUser(db, who, { aal: "aal2" });

async function storeObject(path: string, owner: string | null, ago = "0 minutes"): Promise<void> {
  await db.query(
    "insert into storage.objects (bucket_id, name, owner_id, created_at) values ($1, $2, $3, now() - $4::interval)",
    [BUCKET, path, owner, ago],
  );
}

/** The error a statement raises, as code and message, or "ok". */
async function outcome(promise: Promise<unknown[]>): Promise<string> {
  try {
    const rows = await promise;
    return `ok ${rows.length}`;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${e.code} ${e.message}`;
  }
}

/** As an API role with request.jwt.claims empty, as a probe would set it. */
function emptyClaimsAs(role: "authenticated" | "anon"): Query {
  return async <T>(sql: string, params: unknown[] = []) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', '', true)");
      await tx.query(`set local role ${role}`);
      return (await tx.query<T>(sql, params)).rows;
    });
}

/** As authenticated with JWT claims that carry no role claim. */
function withoutRoleClaim(userId: string): Query {
  return async <T>(sql: string, params: unknown[] = []) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, aal: "aal2" })]);
      await tx.query("set local role authenticated");
      return (await tx.query<T>(sql, params)).rows;
    });
}

async function objectExists(path: string): Promise<boolean> {
  const { rows } = await db.query("select 1 from storage.objects where bucket_id = $1 and name = $2", [BUCKET, path]);
  return rows.length === 1;
}

describe("L1 folder_is_sensitive", () => {
  const SQL = "portal.folder_is_sensitive($1::uuid)";

  it("answers null to staff who can't see the folder, so a hidden folder and a missing one look the same", async () => {
    for (const who of [f.staffOutsider, f.leadership]) {
      const q = await aal2(who);
      expect(await one(q, SQL, [f.folder]), who).toBeNull();
      expect(await one(q, SQL, [NOWHERE]), who).toBeNull();
    }
    // Staff outside Hospitality can't see its ordinary folder either; leadership can.
    expect(await one(await aal2(f.staffOutsider), SQL, [f.hospitalityFolder])).toBeNull();
    expect(await one(await aal2(f.leadership), SQL, [f.hospitalityFolder])).toBe(false);
  });

  it("answers null to pending and suspended members of the ministry", async () => {
    for (const who of [f.pending, f.suspended]) {
      const q = await aal2(who);
      expect(await one(q, SQL, [f.folder]), who).toBeNull();
      expect(await one(q, SQL, [NOWHERE]), who).toBeNull();
    }
  });

  it("still answers members, admins, super admins and the service role", async () => {
    expect(await one(await aal2(f.team), SQL, [f.folder])).toBe(true);
    expect(await one(await aal2(f.lead), SQL, [f.folder])).toBe(true);
    expect(await one(await aal2(f.hospitalityMember), SQL, [f.hospitalityFolder])).toBe(false);
    // The content admin can't see the sensitive folder but keeps the answer.
    expect(await one(await aal2(f.contentAdmin), SQL, [f.folder])).toBe(true);
    expect(await one(await aal2(f.contentAdmin), SQL, [f.hospitalityFolder])).toBe(false);
    expect(await one(await aal2(f.superAdmin), SQL, [f.folder])).toBe(true);
    expect(await one(await asService(db), SQL, [f.folder])).toBe(true);
    expect(await one(await asService(db), SQL, [f.hospitalityFolder])).toBe(false);
  });

  it("a null folder (a forum path) is false for everyone, so forum attachments are unaffected", async () => {
    expect(await one(await aal2(f.staffOutsider), "portal.folder_is_sensitive(null)")).toBe(false);
    expect(await one(await aal2(f.pending), "portal.folder_is_sensitive(null)")).toBe(false);
  });

  it("the unlock prompt still works: a member's begin_sensitive_unlock_attempt isn't refused as not sensitive", async () => {
    const q = await aal2(f.team);
    expect(await sqlState(q("select portal.begin_sensitive_unlock_attempt($1)", [f.folder]))).toBeUndefined();
  });

  it("the service role's orphan listing still finds an old orphan in a sensitive folder", async () => {
    const orphan = `${f.folder}/${crypto.randomUUID()}-orphan.pdf`;
    await storeObject(orphan, f.lead, "4 hours");
    const rows = await (await asService(db))<{ p: string }>("select p from portal.folder_orphan_paths() p");
    expect(rows.map((r) => r.p)).toContain(orphan);
  });
});

describe("L1 trusted callers", () => {
  it("a token with no role claim is not trusted", async () => {
    const q = withoutRoleClaim(f.staffOutsider);
    expect(await one(q, "portal.folder_is_sensitive($1::uuid)", [f.folder])).toBeNull();
    expect(await one(q, "portal.ministry_has_sensitive_folder($1::uuid)", [f.altar])).toBeNull();
    const old = `${f.folder}/${crypto.randomUUID()}-old.pdf`;
    await storeObject(old, f.lead, "3 hours");
    expect(await one(q, "portal.upload_too_old($1)", [old])).toBeNull();
  });

  it("an API role with empty claims is not trusted: authenticated gets null, anon can't call", async () => {
    const authed = emptyClaimsAs("authenticated");
    expect(await one(authed, "portal.folder_is_sensitive($1::uuid)", [f.folder])).toBeNull();
    expect(await one(authed, "portal.ministry_has_sensitive_folder($1::uuid)", [f.altar])).toBeNull();
    const old = `${f.folder}/${crypto.randomUUID()}-old.pdf`;
    await storeObject(old, f.lead, "3 hours");
    expect(await one(authed, "portal.upload_too_old($1)", [old])).toBeNull();
    // anon has no EXECUTE on the helpers; through a definer wrapper it isn't trusted either.
    await expect(one(emptyClaimsAs("anon"), "portal.folder_is_sensitive($1::uuid)", [f.folder])).rejects.toThrow(/permission denied/);
    await db.exec(`create function public.zz_trusted() returns boolean language sql stable security definer set search_path = ''
                   as $$ select portal.trusted_caller() $$;
                   grant execute on function public.zz_trusted() to anon, authenticated`);
    expect(await one(emptyClaimsAs("anon"), "public.zz_trusted()")).toBe(false);
    expect(await one(emptyClaimsAs("authenticated"), "public.zz_trusted()")).toBe(false);
  });

  it("inside a definer helper the role setting still shows the SET ROLE value", async () => {
    await db.exec(`create function portal.zz_probe_role() returns text language sql stable security definer set search_path = ''
                   as $$ select current_setting('role', true) || '/' || current_user $$;
                   grant execute on function portal.zz_probe_role() to authenticated, service_role`);
    const rows = await emptyClaimsAs("authenticated")<{ v: string }>("select portal.zz_probe_role() as v");
    expect(rows[0].v).toMatch(/^authenticated\//);
    expect(rows[0].v).not.toBe("authenticated/authenticated");
    const svc = await (await asService(db))<{ v: string }>("select portal.zz_probe_role() as v");
    expect(svc[0].v).toMatch(/^service_role\//);
  });

  it("the service role with empty claims still gets the real answer", async () => {
    const q: Query = async <T>(sql: string, params: unknown[] = []) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', '', true)");
        await tx.query("set local role service_role");
        return (await tx.query<T>(sql, params)).rows;
      });
    const orphan = `${f.folder}/${crypto.randomUUID()}-orphan.pdf`;
    await storeObject(orphan, f.lead, "4 hours");
    expect((await q<{ p: string }>("select p from portal.folder_orphan_paths() p")).map((r) => r.p)).toContain(orphan);
  });

  it("a session with no JWT at all (cron, migrations) gets the real answer", async () => {
    const q: Query = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
    expect(await one(q, "portal.folder_is_sensitive($1::uuid)", [f.folder])).toBe(true);
    expect(await one(q, "portal.ministry_has_sensitive_folder($1::uuid)", [f.altar])).toBe(true);
    const orphan = `${f.folder}/${crypto.randomUUID()}-orphan.pdf`;
    await storeObject(orphan, f.lead, "4 hours");
    expect((await q<{ p: string }>("select p from portal.folder_orphan_paths() p")).map((r) => r.p)).toContain(orphan);
  });
});

describe("ministry_members writes stay admin-only (guard_sensitive_membership relies on it)", () => {
  it("every insert, update, delete or all policy on ministry_members is admin-gated", async () => {
    const { rows } = await db.query<{ policyname: string; permissive: string; qual: string | null; with_check: string | null }>(
      `select policyname, permissive, qual, with_check from pg_policies
        where schemaname = 'public' and tablename = 'ministry_members' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')`,
    );
    expect(rows.length).toBeGreaterThan(0);
    // Each expression must be the admin check and nothing else: an `is_admin() OR ...`
    // policy would let someone else write and skip the sensitive-membership guard.
    const adminOnly = (expr: string | null) =>
      expr === null || /^\(*\s*SELECT portal\.is_admin\(\) AS is_admin\s*\)*$/i.test(expr.trim());
    const notAdmin = rows.filter(
      (r) => r.permissive === "PERMISSIVE" && (!adminOnly(r.qual) || !adminOnly(r.with_check) || (r.qual === null && r.with_check === null)),
    );
    expect(notAdmin.map((r) => `${r.policyname}: ${r.qual} / ${r.with_check}`)).toEqual([]);
  });
});

describe("L1 trigger paths give the same answer for sensitive and ordinary ministries", () => {
  it("plain staff get the same refusal inserting, updating or deleting ministry_members", async () => {
    const q = await aal2(f.staffOutsider);
    const insert = "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team') returning 1";
    const altarInsert = await outcome(q(insert, [f.altar, f.staffOutsider]));
    expect(altarInsert).toMatch(/row-level security/);
    expect(await outcome(q(insert, [f.hospitality, f.staffOutsider]))).toBe(altarInsert);

    const update = "update public.ministry_members set role = 'lead' where ministry_id = $1 returning 1";
    expect(await outcome(q(update, [f.altar]))).toBe(await outcome(q(update, [f.hospitality])));
    const del = "delete from public.ministry_members where ministry_id = $1 returning 1";
    expect(await outcome(q(del, [f.altar]))).toBe(await outcome(q(del, [f.hospitality])));
    expect(await outcome(q(del, [f.altar]))).toBe("ok 0");
  });

  it("the membership guard still stops an aal1 admin, and lets a super admin at aal2 through", async () => {
    const aal1 = await asUser(db, f.contentAdmin, { aal: "aal1" });
    expect(
      await outcome(aal1("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team') returning 1", [f.altar, f.staffOutsider])),
    ).toMatch(/^42501 Only a super admin/);
    // The same admin on an ordinary ministry is fine.
    expect(
      await outcome(aal1("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team') returning 1", [f.hospitality, f.staffOutsider])),
    ).toBe("ok 1");
    const sa = await aal2(f.superAdmin);
    expect(
      await outcome(sa("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team') returning 1", [f.altar, f.staffOutsider])),
    ).toBe("ok 1");
  });

  it("guard_ministry_plan still refuses a sensitive file for a trusted writer", async () => {
    const { rows } = await db.query<{ id: string }>("select id from public.files where storage_path = $1", [f.filePath]);
    expect(
      await outcome(db.query("update public.ministry_plans set file_id = $1 where ministry_id = $2", [rows[0].id, f.altar]).then((r) => r.rows)),
    ).toMatch(/^22023/);
  });
});

describe("L1 ministry_has_sensitive_folder", () => {
  const SQL = "portal.ministry_has_sensitive_folder($1::uuid)";

  it("answers null to staff outside the ministry, leadership, and pending or suspended members", async () => {
    for (const who of [f.staffOutsider, f.leadership, f.pending, f.suspended, f.hospitalityMember]) {
      const q = await aal2(who);
      expect(await one(q, SQL, [f.altar]), who).toBeNull();
      expect(await one(q, SQL, [NOWHERE]), who).toBeNull();
    }
    expect(await one(await aal2(f.staffOutsider), SQL, [f.hospitality])).toBeNull();
  });

  it("still answers members, admins, super admins and the service role", async () => {
    expect(await one(await aal2(f.team), SQL, [f.altar])).toBe(true);
    expect(await one(await aal2(f.hospitalityMember), SQL, [f.hospitality])).toBe(false);
    expect(await one(await aal2(f.contentAdmin), SQL, [f.altar])).toBe(true);
    expect(await one(await aal2(f.contentAdmin), SQL, [f.hospitality])).toBe(false);
    expect(await one(await aal2(f.superAdmin), SQL, [f.altar])).toBe(true);
    expect(await one(await asService(db), SQL, [f.altar])).toBe(true);
  });

  it("the membership guard still stops an aal1 admin changing a sensitive ministry", async () => {
    const q = await asUser(db, f.contentAdmin, { aal: "aal1" });
    expect(
      await sqlState(q("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [f.altar, f.staffOutsider])),
    ).toBe("42501");
  });
});

describe("L1 file_row_exists", () => {
  const SQL = "portal.file_row_exists($1)";

  it("answers null to approved staff who can't see the folder, for a real row and a missing one alike", async () => {
    const missing = `${f.folder}/${crypto.randomUUID()}-nothing.pdf`;
    for (const who of [f.staffOutsider, f.leadership]) {
      const q = await aal2(who);
      expect(await one(q, SQL, [f.filePath]), who).toBeNull();
      expect(await one(q, SQL, [missing]), who).toBeNull();
    }
  });

  it("answers false to pending and suspended people whatever the path", async () => {
    for (const who of [f.pending, f.suspended]) {
      const q = await aal2(who);
      expect(await one(q, SQL, [f.filePath]), who).toBe(false);
      expect(await one(q, SQL, ["nothing"]), who).toBe(false);
    }
  });

  it("still answers people who can see the folder, and admins", async () => {
    expect(await one(await aal2(f.team), SQL, [f.filePath])).toBe(true);
    expect(await one(await aal2(f.team), SQL, [`${f.folder}/${crypto.randomUUID()}-x.pdf`])).toBe(false);
    expect(await one(await aal2(f.contentAdmin), SQL, [f.filePath])).toBe(true);
    expect(await one(await aal2(f.superAdmin), SQL, [f.filePath])).toBe(true);
  });

  it("answers forum paths for people who can see the thread, and null for a removed thread", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.forum_threads (category, title, body, author_id) values ('general', 'T', 'Body', $1) returning id",
      [f.staffOutsider],
    );
    const thread = rows[0].id;
    const path = `forum/${thread}/${crypto.randomUUID()}-a.pdf`;
    await db.query(
      `insert into public.forum_attachments (thread_id, reply_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, null, $2, 'a.pdf', 10, 'application/pdf', $3)`,
      [thread, path, f.staffOutsider],
    );
    expect(await one(await aal2(f.hospitalityMember), SQL, [path])).toBe(true);
    expect(await one(await aal2(f.hospitalityMember), SQL, [`forum/${thread}/${crypto.randomUUID()}-b.pdf`])).toBe(false);
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [thread]);
    expect(await one(await aal2(f.hospitalityMember), SQL, [path])).toBeNull();
  });

  it("orphan delete is unchanged: an uploader deletes their own orphan but never an object a row points at", async () => {
    const q = await asUser(db, f.hospitalityMember);
    const orphan = `${f.hospitalityFolder}/${crypto.randomUUID()}-orphan.pdf`;
    await storeObject(orphan, f.hospitalityMember);
    await q("delete from storage.objects where bucket_id = $1 and name = $2", [BUCKET, orphan]);
    expect(await objectExists(orphan)).toBe(false);

    const kept = `${f.hospitalityFolder}/${crypto.randomUUID()}-kept.pdf`;
    await storeObject(kept, f.hospitalityMember);
    await db.query(
      "insert into public.files (folder_id, storage_path, name, size_bytes, mime) values ($1, $2, 'kept.pdf', 10, 'application/pdf')",
      [f.hospitalityFolder, kept],
    );
    await q("delete from storage.objects where bucket_id = $1 and name = $2", [BUCKET, kept]);
    expect(await objectExists(kept)).toBe(true);
  });

  // folders_check keeps leadership-only folders church-wide, so a lead can always see
  // their ministry's folders today; the lead branch mirrors portal_files_delete.
  it("a lead deletes someone else's orphan in their ministry's folder, but not an object a row points at", async () => {
    const q = await asUser(db, f.hospitalityMember);
    const orphan = `${f.hospitalityFolder}/${crypto.randomUUID()}-orphan.pdf`;
    await storeObject(orphan, f.staffOutsider);
    await q("delete from storage.objects where bucket_id = $1 and name = $2", [BUCKET, orphan]);
    expect(await objectExists(orphan)).toBe(false);

    const kept = `${f.hospitalityFolder}/${crypto.randomUUID()}-kept.pdf`;
    await storeObject(kept, f.staffOutsider);
    await db.query(
      "insert into public.files (folder_id, storage_path, name, size_bytes, mime) values ($1, $2, 'kept.pdf', 10, 'application/pdf')",
      [f.hospitalityFolder, kept],
    );
    await q("delete from storage.objects where bucket_id = $1 and name = $2", [BUCKET, kept]);
    expect(await objectExists(kept)).toBe(true);
  });

  it("someone who lost sight of a folder still can't delete an object a row points at", async () => {
    const kept = `${f.hospitalityFolder}/${crypto.randomUUID()}-kept.pdf`;
    await storeObject(kept, f.staffOutsider);
    await db.query(
      "insert into public.files (folder_id, storage_path, name, size_bytes, mime) values ($1, $2, 'kept.pdf', 10, 'application/pdf')",
      [f.hospitalityFolder, kept],
    );
    await (await asUser(db, f.staffOutsider))("delete from storage.objects where bucket_id = $1 and name = $2", [BUCKET, kept]);
    expect(await objectExists(kept)).toBe(true);
  });
});

describe("L1 upload_too_old", () => {
  const SQL = "portal.upload_too_old($1)";

  it("answers pending and suspended people nothing", async () => {
    const old = `${f.folder}/${crypto.randomUUID()}-old.pdf`;
    await storeObject(old, f.lead, "3 hours");
    for (const who of [f.pending, f.suspended]) {
      expect(await one(await aal2(who), SQL, [old]), who).toBeNull();
    }
  });

  it("answers null to approved staff who can't see the object's folder", async () => {
    const old = `${f.folder}/${crypto.randomUUID()}-old.pdf`;
    await storeObject(old, f.lead, "3 hours");
    for (const who of [f.staffOutsider, f.leadership]) {
      expect(await one(await aal2(who), SQL, [old]), who).toBeNull();
      expect(await one(await aal2(who), SQL, [`${f.folder}/${crypto.randomUUID()}-none.pdf`]), who).toBeNull();
    }
  });

  it("still answers members of the folder", async () => {
    const old = `${f.folder}/${crypto.randomUUID()}-old.pdf`;
    const fresh = `${f.folder}/${crypto.randomUUID()}-fresh.pdf`;
    await storeObject(old, f.lead, "3 hours");
    await storeObject(fresh, f.lead);
    const q = await aal2(f.lead);
    expect(await one(q, SQL, [old])).toBe(true);
    expect(await one(q, SQL, [fresh])).toBe(false);
  });

  it("a sensitive files row still goes in for a fresh upload and not for a stale one", async () => {
    await db.query(
      `insert into public.sensitive_unlocks (profile_id, session_id, folder_id, unlocked_at) values ($1, $2, $3, now() - interval '1 minute')`,
      [f.lead, defaultSessionId(f.lead), f.folder],
    );
    const q = await aal2(f.lead);
    const insert = `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
                    values ($1, $2, 'x.pdf', 10, 'application/pdf', $3)`;
    const fresh = `${f.folder}/${crypto.randomUUID()}-fresh.pdf`;
    await storeObject(fresh, f.lead);
    expect(await sqlState(q(insert, [f.folder, fresh, f.lead]))).toBeUndefined();
    const stale = `${f.folder}/${crypto.randomUUID()}-stale.pdf`;
    await storeObject(stale, f.lead, "3 hours");
    expect(await sqlState(q(insert, [f.folder, stale, f.lead]))).toBe("42501");
  });
});

async function audits(action: string) {
  const { rows } = await db.query<{ actor_id: string | null; target_type: string; target_id: string | null; detail: unknown }>(
    "select actor_id, target_type, target_id, detail from public.audit_log where action = $1 order by id",
    [action],
  );
  return rows;
}

describe("L2 set_plan_approver", () => {
  const SET = "select portal.set_plan_approver($1, $2)";

  it("an admin can't make themselves an approver, or turn their own approval off", async () => {
    const q = await aal2(f.contentAdmin);
    expect(await sqlState(q(SET, [f.contentAdmin, true]))).toBe("42501");
    expect(await sqlState(q(SET, [f.contentAdmin, false]))).toBe("42501");
    expect(await audits("plan.approver")).toEqual([]);
    // Another person is still fine.
    await q(SET, [f.leadership, true]);
    expect(await audits("plan.approver")).toHaveLength(1);
  });

  it("a super admin still sets their own", async () => {
    await (await aal2(f.superAdmin))(SET, [f.superAdmin, true]);
    const { rows } = await db.query<{ approves_plans: boolean }>("select approves_plans from public.profiles where id = $1", [f.superAdmin]);
    expect(rows[0].approves_plans).toBe(true);
  });
});

describe("L3 admin audit events", () => {
  it("authenticated can no longer execute log_admin_event; anon can't either", async () => {
    const { rows } = await db.query<{ authed: boolean; anon: boolean }>(
      `select has_function_privilege('authenticated', 'portal.log_admin_event(text, text, uuid, jsonb)', 'execute') as authed,
              has_function_privilege('anon', 'portal.log_admin_event(text, text, uuid, jsonb)', 'execute') as anon`,
    );
    expect(rows[0]).toEqual({ authed: false, anon: false });
    const q = await aal2(f.superAdmin);
    await expect(q("select portal.log_admin_event('ministry.rename', 'ministry', $1, '{}'::jsonb)", [f.altar])).rejects.toThrow(
      /permission denied/,
    );
    await expect(q("select portal.log_admin_event('digest.manual_send', 'digest', null, '{}'::jsonb)")).rejects.toThrow(/permission denied/);
    expect(await audits("ministry.rename")).toEqual([]);
    expect(await audits("digest.manual_send")).toEqual([]);
  });

  it("a rename writes one ministry.rename row as the admin; a save with the same name writes none", async () => {
    const q = await aal2(f.contentAdmin);
    await q("update public.ministries set name = 'Altar Ministry' where id = $1", [f.altar]);
    await q("update public.ministries set name = 'Altar Ministry', description = 'New words' where id = $1", [f.altar]);
    expect(await audits("ministry.rename")).toEqual([
      { actor_id: f.contentAdmin, target_type: "ministry", target_id: f.altar, detail: { old_name: "Altar Call", name: "Altar Ministry" } },
    ]);
  });

  it("archive and restore each write a ministry.archive row", async () => {
    const q = await aal2(f.contentAdmin);
    await q("update public.ministries set archived = true where id = $1", [f.hospitality]);
    await q("update public.ministries set archived = false where id = $1", [f.hospitality]);
    expect(await audits("ministry.archive")).toEqual([
      { actor_id: f.contentAdmin, target_type: "ministry", target_id: f.hospitality, detail: { name: "Hospitality", archived: true } },
      { actor_id: f.contentAdmin, target_type: "ministry", target_id: f.hospitality, detail: { name: "Hospitality", archived: false } },
    ]);
  });

  it("a refused update writes nothing", async () => {
    await (await asUser(db, f.contentAdmin, { aal: "aal1" }))("update public.ministries set name = 'X' where id = $1", [f.altar]);
    await (await aal2(f.staffOutsider))("update public.ministries set archived = true where id = $1", [f.altar]);
    expect(await audits("ministry.rename")).toEqual([]);
    expect(await audits("ministry.archive")).toEqual([]);
  });

  it("an admin's avatar change is still audited through admin_set_avatar", async () => {
    const { rows } = await db.query<{ prosrc: string }>("select prosrc from pg_proc where proname = 'admin_set_avatar'");
    expect(rows[0].prosrc).toMatch(/portal\.log_admin_event\(/);
  });
});

describe("L4 set_plan_dates", () => {
  const SET = "select portal.set_plan_dates($1, $2, $3)";

  it("leadership at aal2 is refused with 42501 and nothing changes", async () => {
    expect(await sqlState((await aal2(f.leadership))(SET, ["2027-01-18", null, null]))).toBe("42501");
    const { rows } = await db.query<{ initial_due: string }>("select initial_due::text from public.plan_dates");
    expect(rows).toEqual([{ initial_due: "2027-01-11" }]);
    expect(await audits("plan.dates")).toEqual([]);
  });

  it("an admin needs aal2; an admin and a super admin at aal2 set them", async () => {
    expect(await sqlState((await asUser(db, f.contentAdmin, { aal: "aal1" }))(SET, ["2027-01-18", null, null]))).toBe("42501");
    await (await aal2(f.contentAdmin))(SET, ["2027-01-18", null, null]);
    await (await aal2(f.superAdmin))(SET, ["2027-01-25", null, null]);
    const { rows } = await db.query<{ initial_due: string; updated_by: string }>("select initial_due::text, updated_by from public.plan_dates");
    expect(rows).toEqual([{ initial_due: "2027-01-25", updated_by: f.superAdmin }]);
    expect((await audits("plan.dates")).map((r) => r.actor_id)).toEqual([f.contentAdmin, f.superAdmin]);
  });
});
