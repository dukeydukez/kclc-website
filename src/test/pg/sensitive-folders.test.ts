import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb, defaultSessionId, type Query } from "./db";

// Sensitive folders, migration 1 (20261225000100): the flag, server-written
// unlocks, narrowed visibility, restrictive file policies, the membership and
// folder guards, and two-step for sensitive-ministry members.

type Status = "pending" | "approved" | "declined" | "suspended";
type ChurchRole = "super_admin" | "admin" | "leadership" | "staff";

const FAR = "2999-01-01";
const PAST = "2020-01-01";
const BUCKET = "portal-files";
const OTHER_SESSION = "00000000-0000-4000-8000-000000000099";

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
  emptyFolder: string;
  fileA: string;
  fileB: string;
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

// Setup runs as the superuser, the way GoTrue and the dashboard would.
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

async function ministry(slug: string, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $2) returning id",
    [slug, name],
  );
  return rows[0].id;
}

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)", [
    ministryId,
    profileId,
    role,
  ]);
}

async function folder(ministryId: string, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.folders (name, ministry_id, visibility) values ($1, $2, 'ministry') returning id",
    [name, ministryId],
  );
  return rows[0].id;
}

async function file(folderId: string, name: string, postId: string | null = null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.files (folder_id, storage_path, name, size_bytes, mime, post_id)
     values ($1::uuid, $1::text || '/' || gen_random_uuid() || '-' || $2::text, $2::text, 10, 'application/pdf', $3::uuid) returning id`,
    [folderId, name, postId],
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
  const emptyFolder = await folder(altar, "Empty locked");
  const fileA = await file(sensitiveFolder, "names.pdf");
  const fileB = await file(sensitiveFolder, "needs.pdf");
  const hospitalityFolder = await folder(hospitality, "Rotas");
  // Trusted writer (the migration role), as a super admin's RPC would be.
  await db.query("update public.folders set sensitive = true where id = any($1::uuid[])", [
    [sensitiveFolder, emptyFolder],
  ]);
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
    emptyFolder,
    fileA,
    fileB,
    hospitalityFolder,
  };
}

/** Stages an unlock row the way grant_sensitive_unlock would, at a chosen age. */
async function unlock(
  profileId: string,
  folderId: string,
  opts: { minutesAgo?: number; sessionId?: string } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.sensitive_unlocks (profile_id, session_id, folder_id, unlocked_at)
     values ($1, $2, $3, now() - make_interval(mins => $4)) returning id`,
    [profileId, opts.sessionId ?? defaultSessionId(profileId), folderId, opts.minutesAgo ?? 1],
  );
  return rows[0].id;
}

/** A verified TOTP factor enrolled two days ago, the only kind grant_sensitive_unlock accepts. */
async function settledFactor(userId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.mfa_factors (user_id, factor_type, status, created_at) values ($1, 'totp', 'verified', now() - interval '2 days') returning id",
    [userId],
  );
  // Verified two days ago too, in the ledger grant_sensitive_unlock reads (20261226000100).
  await db.query(
    `insert into portal.mfa_factor_ledger (factor_id, user_id, factor_type, enrolled_at, first_verified_at, source)
     select id, user_id, factor_type, created_at, created_at, 'backfill' from auth.mfa_factors where id = $1 and status = 'verified'`,
    [rows[0].id],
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

async function bool(q: Query, sql: string, params: unknown[] = []): Promise<boolean> {
  const rows = await q<{ v: boolean }>(`select ${sql} as v`, params);
  return rows[0].v;
}

function aal2(userId: string, sessionId?: string): Promise<Query> {
  return asUser(db, userId, { aal: "aal2", sessionId });
}

async function seesFolder(userId: string, folderId: string): Promise<boolean> {
  const q = await aal2(userId);
  const rows = await q("select id from public.folders where id = $1", [folderId]);
  return rows.length === 1;
}

describe("unlocks", () => {
  it("an unlock 14 minutes old for this session and folder makes can_open_sensitive true; at 16 minutes false", async () => {
    const q = await aal2(f.team);
    await unlock(f.team, f.folder, { minutesAgo: 14 });
    expect(await bool(q, "portal.can_open_sensitive($1)", [f.folder])).toBe(true);
    await db.query("delete from public.sensitive_unlocks");
    await unlock(f.team, f.folder, { minutesAgo: 16 });
    expect(await bool(q, "portal.can_open_sensitive($1)", [f.folder])).toBe(false);
  });

  it("an unlock for another session_id or another folder doesn't count", async () => {
    await unlock(f.team, f.folder, { sessionId: OTHER_SESSION });
    await unlock(f.team, f.emptyFolder);
    const q = await aal2(f.team);
    expect(await bool(q, "portal.can_open_sensitive($1)", [f.folder])).toBe(false);
    expect(await bool(q, "portal.current_unlock($1) is null", [f.folder])).toBe(true);
    const other = await aal2(f.team, OTHER_SESSION);
    expect(await bool(other, "portal.can_open_sensitive($1)", [f.folder])).toBe(true);
  });

  it("a session_id claim that isn't a UUID unlocks nothing and raises nothing", async () => {
    await unlock(f.team, f.folder);
    const q = await asUser(db, f.team, { aal: "aal2", sessionId: "not-a-uuid" });
    expect(await bool(q, "portal.current_unlock($1) is null", [f.folder])).toBe(true);
  });

  it("authenticated can't select, insert or delete sensitive_unlocks", async () => {
    await unlock(f.team, f.folder);
    const q = await aal2(f.team);
    expect(await sqlState(q("select * from public.sensitive_unlocks"))).toBe("42501");
    expect(
      await sqlState(
        q("insert into public.sensitive_unlocks (profile_id, session_id, folder_id) values ($1, $2, $3)", [
          f.team,
          defaultSessionId(f.team),
          f.folder,
        ]),
      ),
    ).toBe("42501");
    expect(await sqlState(q("delete from public.sensitive_unlocks"))).toBe("42501");
  });

  it("grant_sensitive_unlock isn't executable by authenticated; as service_role it refuses a non-member and a non-sensitive folder with 42501 and inserts for a member", async () => {
    const { rows } = await db.query<{ can: boolean }>(
      "select has_function_privilege('authenticated', 'portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid)', 'execute') as can",
    );
    expect(rows[0].can).toBe(false);
    const q = await aal2(f.team);
    const teamFactor = await settledFactor(f.team);
    expect(
      await sqlState(
        q("select portal.grant_sensitive_unlock($1, $2, $3, $4)", [f.team, OTHER_SESSION, f.folder, teamFactor]),
      ),
    ).toBe("42501");

    const svc = await asService(db);
    const grant = "select portal.grant_sensitive_unlock($1, $2, $3, $4) as id";
    for (const [who, where] of [
      [f.staffOutsider, f.folder],
      [f.leadership, f.folder],
      [f.pending, f.folder],
      [f.hospitalityMember, f.hospitalityFolder],
    ]) {
      expect(await sqlState(svc(grant, [who, OTHER_SESSION, where, await settledFactor(who)]))).toBe("42501");
    }
    const granted = await svc<{ id: string }>(grant, [f.team, OTHER_SESSION, f.folder, teamFactor]);
    const { rows: stored } = await db.query<{ profile_id: string; session_id: string; folder_id: string }>(
      "select profile_id, session_id::text, folder_id from public.sensitive_unlocks where id = $1",
      [granted[0].id],
    );
    expect(stored).toEqual([{ profile_id: f.team, session_id: OTHER_SESSION, folder_id: f.folder }]);
    // A super admin who isn't on the team can be granted an unlock too.
    expect(
      await sqlState(svc(grant, [f.superAdmin, OTHER_SESSION, f.folder, await settledFactor(f.superAdmin)])),
    ).toBeUndefined();
  });

  it("lock_my_sensitive_folders deletes only the caller's rows", async () => {
    await unlock(f.team, f.folder);
    await unlock(f.team, f.emptyFolder, { sessionId: OTHER_SESSION });
    await unlock(f.lead, f.folder);
    const q = await aal2(f.team);
    await q("select portal.lock_my_sensitive_folders()");
    const { rows } = await db.query<{ profile_id: string }>("select profile_id from public.sensitive_unlocks");
    expect(rows).toEqual([{ profile_id: f.lead }]);
  });

  it("current_unlock_until is null for a non-member, null after expiry, and the window's end for a member with a live unlock", async () => {
    await unlock(f.staffOutsider, f.folder);
    const outsider = await aal2(f.staffOutsider);
    expect(await bool(outsider, "portal.current_unlock_until($1) is null", [f.folder])).toBe(true);

    await unlock(f.lead, f.folder, { minutesAgo: 16 });
    const lead = await aal2(f.lead);
    expect(await bool(lead, "portal.current_unlock_until($1) is null", [f.folder])).toBe(true);

    const id = await unlock(f.team, f.folder, { minutesAgo: 5 });
    const { rows: expected } = await db.query<{ until: string }>(
      "select (unlocked_at + interval '15 minutes')::text as until from public.sensitive_unlocks where id = $1",
      [id],
    );
    const team = await aal2(f.team);
    const rows = await team<{ until: string }>("select portal.current_unlock_until($1)::text as until", [f.folder]);
    expect(rows[0].until).toBe(expected[0].until);
  });
});

describe("who can see a sensitive folder", () => {
  it("leadership, the content admin, the staff non-member, the pending member and the suspended member see no folder row", async () => {
    for (const who of [f.leadership, f.contentAdmin, f.staffOutsider, f.pending, f.suspended]) {
      expect(await seesFolder(who, f.folder)).toBe(false);
    }
    expect(await seesFolder(f.team, f.folder)).toBe(true);
    expect(await seesFolder(f.lead, f.folder)).toBe(true);
  });

  it("the super admin non-member sees the folder", async () => {
    expect(await seesFolder(f.superAdmin, f.folder)).toBe(true);
  });

  it("can_upload_to is true for a team member with an unlock and false without one", async () => {
    const q = await aal2(f.team);
    expect(await bool(q, "portal.can_upload_to($1)", [f.folder])).toBe(false);
    await unlock(f.team, f.folder);
    expect(await bool(q, "portal.can_upload_to($1)", [f.folder])).toBe(true);
  });

  it("can_manage_folder is true for the lead with an unlock, false for the team member and the content admin", async () => {
    for (const who of [f.lead, f.team, f.contentAdmin]) await unlock(who, f.folder);
    expect(await bool(await aal2(f.lead), "portal.can_manage_folder($1)", [f.folder])).toBe(true);
    expect(await bool(await aal2(f.team), "portal.can_manage_folder($1)", [f.folder])).toBe(false);
    expect(await bool(await aal2(f.contentAdmin), "portal.can_manage_folder($1)", [f.folder])).toBe(false);
    await db.query("delete from public.sensitive_unlocks where profile_id = $1", [f.lead]);
    expect(await bool(await aal2(f.lead), "portal.can_manage_folder($1)", [f.folder])).toBe(false);
    // Non-sensitive folders keep the old rule: a content admin manages them.
    expect(await bool(await aal2(f.contentAdmin), "portal.can_manage_folder($1)", [f.hospitalityFolder])).toBe(true);
  });

  it("guard: a content admin's filtered rename of a sensitive folder matches no row (the restrictive select hides it)", async () => {
    const q = await aal2(f.contentAdmin);
    const renamed = await q("update public.folders set name = 'Renamed' where id = $1 returning id", [f.folder]);
    expect(renamed).toHaveLength(0);
  });

  it("a content admin's update with no where clause renames no sensitive folder but still renames a non-sensitive one", async () => {
    const q = await aal2(f.contentAdmin);
    await q("update public.folders set name = 'PWNED-' || gen_random_uuid()::text");
    const { rows } = await db.query<{ id: string; name: string }>(
      "select id, name from public.folders where id = any($1::uuid[])",
      [[f.folder, f.emptyFolder, f.hospitalityFolder]],
    );
    const names = Object.fromEntries(rows.map((r) => [r.id, r.name]));
    expect(names[f.folder]).toBe("Prayer requests");
    expect(names[f.emptyFolder]).toBe("Empty locked");
    expect(names[f.hospitalityFolder]).toMatch(/^PWNED-/);
  });

  it("turning sensitive off restores leadership's view", async () => {
    expect(await seesFolder(f.leadership, f.folder)).toBe(false);
    const sa = await aal2(f.superAdmin);
    await sa("select portal.set_folder_sensitive($1, false)", [f.folder]);
    expect(await seesFolder(f.leadership, f.folder)).toBe(true);
    expect(await seesFolder(f.contentAdmin, f.folder)).toBe(true);
  });
});

describe("membership guard", () => {
  it("a content admin's insert, update and delete on Altar Call's members raise 42501", async () => {
    const q = await aal2(f.contentAdmin);
    expect(
      await sqlState(
        q("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [
          f.altar,
          f.contentAdmin,
        ]),
      ),
    ).toBe("42501");
    expect(
      await sqlState(
        q("update public.ministry_members set role = 'lead' where ministry_id = $1 and profile_id = $2", [
          f.altar,
          f.team,
        ]),
      ),
    ).toBe("42501");
    expect(
      await sqlState(
        q("delete from public.ministry_members where ministry_id = $1 and profile_id = $2", [f.altar, f.team]),
      ),
    ).toBe("42501");
    // Moving a Hospitality membership into Altar Call is refused too.
    expect(
      await sqlState(
        q("update public.ministry_members set ministry_id = $1 where ministry_id = $2 and profile_id = $3", [
          f.altar,
          f.hospitality,
          f.hospitalityMember,
        ]),
      ),
    ).toBe("42501");
  });

  it("a super admin at aal2 succeeds", async () => {
    const q = await aal2(f.superAdmin);
    await q("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [
      f.altar,
      f.staffOutsider,
    ]);
    await q("update public.ministry_members set role = 'lead' where ministry_id = $1 and profile_id = $2", [
      f.altar,
      f.team,
    ]);
    await q("delete from public.ministry_members where ministry_id = $1 and profile_id = $2", [
      f.altar,
      f.staffOutsider,
    ]);
    const { rows } = await db.query<{ role: string }>(
      "select role::text from public.ministry_members where ministry_id = $1 and profile_id = $2",
      [f.altar, f.team],
    );
    expect(rows).toEqual([{ role: "lead" }]);
  });

  it("a content admin can still change Hospitality's members", async () => {
    const q = await aal2(f.contentAdmin);
    await q("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [
      f.hospitality,
      f.staffOutsider,
    ]);
    await q("delete from public.ministry_members where ministry_id = $1 and profile_id = $2", [
      f.hospitality,
      f.staffOutsider,
    ]);
  });

  it("ministry_has_sensitive_folder is true for Altar Call when called as a content admin who can't see the folder, and false for Hospitality", async () => {
    const q = await aal2(f.contentAdmin);
    expect(await seesFolder(f.contentAdmin, f.folder)).toBe(false);
    expect(await bool(q, "portal.ministry_has_sensitive_folder($1)", [f.altar])).toBe(true);
    expect(await bool(q, "portal.ministry_has_sensitive_folder($1)", [f.hospitality])).toBe(false);
  });

  it("guard: the membership and folder guard triggers are not security definer", async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean }>(
      `select p.proname, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'portal' and p.proname in ('guard_sensitive_membership', 'guard_folder_sensitive')
        order by p.proname`,
    );
    expect(rows).toEqual([
      { proname: "guard_folder_sensitive", prosecdef: false },
      { proname: "guard_sensitive_membership", prosecdef: false },
    ]);
  });

  it("offboard_person still removes an Altar Call membership", async () => {
    const q = await aal2(f.superAdmin);
    await q("select portal.offboard_person($1, null)", [f.team]);
    const { rows } = await db.query("select 1 from public.ministry_members where profile_id = $1", [f.team]);
    expect(rows).toHaveLength(0);
  });
});

describe("folder guard", () => {
  it("inserting a folder with sensitive = true as authenticated raises 42501", async () => {
    for (const who of [f.contentAdmin, f.superAdmin]) {
      const q = await aal2(who);
      expect(
        await sqlState(
          q("insert into public.folders (name, ministry_id, visibility, sensitive) values ('New', $1, 'ministry', true)", [
            f.hospitality,
          ]),
        ),
      ).toBe("42501");
    }
  });

  it("a direct update of sensitive by a super admin raises 42501", async () => {
    const q = await aal2(f.superAdmin);
    expect(await sqlState(q("update public.folders set sensitive = false where id = $1", [f.folder]))).toBe("42501");
    expect(
      await sqlState(q("update public.folders set sensitive = true where id = $1", [f.hospitalityFolder])),
    ).toBe("42501");
  });

  it("changing ministry_id or visibility of a sensitive folder raises 42501", async () => {
    const q = await aal2(f.superAdmin);
    expect(
      await sqlState(q("update public.folders set ministry_id = $2 where id = $1", [f.folder, f.hospitality])),
    ).toBe("42501");
    expect(
      await sqlState(q("update public.folders set visibility = 'all' where id = $1", [f.folder])),
    ).toBe("42501");
    // Renaming is fine.
    await q("update public.folders set name = 'Prayer' where id = $1", [f.folder]);
  });

  it("a content admin deleting the (emptied) sensitive folder deletes nothing or raises 42501; a super admin at aal2 can delete it once empty", async () => {
    const admin = await aal2(f.contentAdmin);
    const state = await sqlState(admin("delete from public.folders where id = $1", [f.emptyFolder]));
    expect([undefined, "42501"]).toContain(state);
    const { rows: still } = await db.query("select 1 from public.folders where id = $1", [f.emptyFolder]);
    expect(still).toHaveLength(1);

    const sa = await aal2(f.superAdmin);
    const deleted = await sa("delete from public.folders where id = $1 returning id", [f.emptyFolder]);
    expect(deleted).toHaveLength(1);
  });

  it("a content admin's delete with no where clause leaves every sensitive folder and still deletes a non-sensitive one", async () => {
    const admin = await aal2(f.contentAdmin);
    await admin("delete from public.folders");
    const { rows } = await db.query<{ id: string }>("select id from public.folders where id = any($1::uuid[])", [
      [f.folder, f.emptyFolder, f.hospitalityFolder],
    ]);
    expect(rows.map((r) => r.id).sort()).toEqual([f.folder, f.emptyFolder].sort());
  });

  it("guard: a content admin can't delete Altar Call (no delete grant on ministries) and a folder with files can't be deleted by anyone (on delete restrict)", async () => {
    const admin = await aal2(f.contentAdmin);
    expect(await sqlState(admin("delete from public.ministries where id = $1", [f.altar]))).toBe("42501");
    expect(await sqlState(db.query("delete from public.folders where id = $1", [f.folder]))).toBe("23001");
  });
});

describe("the flag", () => {
  it("set_folder_sensitive raises 42501 for a content admin and for a super admin at aal1 past their date", async () => {
    const admin = await aal2(f.contentAdmin);
    expect(await sqlState(admin("select portal.set_folder_sensitive($1, true)", [f.hospitalityFolder]))).toBe(
      "42501",
    );
    const late = await person("late@kclc.test", { role: "super_admin", mfaFrom: PAST });
    const q = await asUser(db, late, { aal: "aal1" });
    expect(await sqlState(q("select portal.set_folder_sensitive($1, true)", [f.hospitalityFolder]))).toBe("42501");
  });

  it("raises 22023 for an unknown folder and for a church-wide folder", async () => {
    const q = await aal2(f.superAdmin);
    expect(
      await sqlState(q("select portal.set_folder_sensitive(gen_random_uuid(), true)")),
    ).toBe("22023");
    const { rows } = await db.query<{ id: string }>(
      "select id from public.folders where name = 'Policies' and ministry_id is null",
    );
    expect(await sqlState(q("select portal.set_folder_sensitive($1, true)", [rows[0].id]))).toBe("22023");
  });

  it("raises 23514 when a file has a post_id, and when a ministry_plans.file_id points into the folder", async () => {
    const { rows: posts } = await db.query<{ id: string }>(
      "insert into public.posts (ministry_id, author_id, title) values ($1, $2, 'Update') returning id",
      [f.hospitality, f.hospitalityMember],
    );
    await file(f.hospitalityFolder, "attachment.pdf", posts[0].id);
    const q = await aal2(f.superAdmin);
    expect(await sqlState(q("select portal.set_folder_sensitive($1, true)", [f.hospitalityFolder]))).toBe("23514");

    const plans = await ministry("plans", "Plans");
    const plansFolder = await folder(plans, "Plan docs");
    const planFile = await file(plansFolder, "plan.docx");
    await db.query("update public.ministry_plans set file_id = $1 where ministry_id = $2", [planFile, plans]);
    expect(await sqlState(q("select portal.set_folder_sensitive($1, true)", [plansFolder]))).toBe("23514");
  });

  it("writes one folder.sensitive audit row whose detail lists the approved member ids and has no folder name", async () => {
    const intercession = await ministry("intercession", "Intercession");
    const prayLead = await person("pray-lead@kclc.test");
    const prayTeam = await person("pray-team@kclc.test");
    const prayPending = await person("pray-pending@kclc.test", { status: "pending" });
    await join(intercession, prayLead, "lead");
    await join(intercession, prayTeam, "team");
    await join(intercession, prayPending, "team");
    const list = await folder(intercession, "Intercession list");

    const q = await aal2(f.superAdmin);
    await q("select portal.set_folder_sensitive($1, true)", [list]);
    const { rows: flag } = await db.query<{ sensitive: boolean }>(
      "select sensitive from public.folders where id = $1",
      [list],
    );
    expect(flag[0].sensitive).toBe(true);

    const { rows } = await db.query<{ actor_id: string; target_type: string; detail: { on: boolean; members: string[] } }>(
      "select actor_id, target_type, detail from public.audit_log where action = 'folder.sensitive' and target_id = $1",
      [list],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_id).toBe(f.superAdmin);
    expect(rows[0].target_type).toBe("folder");
    expect(rows[0].detail.on).toBe(true);
    expect([...rows[0].detail.members].sort()).toEqual([prayLead, prayTeam].sort());
    expect(JSON.stringify(rows[0].detail)).not.toContain("Intercession");
  });
});

describe("writes into a sensitive folder", () => {
  it("inserting a files row with a post_id into a sensitive folder is refused", async () => {
    const { rows: posts } = await db.query<{ id: string }>(
      "insert into public.posts (ministry_id, author_id, title) values ($1, $2, 'Update') returning id",
      [f.altar, f.lead],
    );
    await unlock(f.lead, f.folder);
    const q = await aal2(f.lead);
    const insert = `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by, post_id)
                    values ($1::uuid, $1::text || '/' || gen_random_uuid() || '-x.pdf', 'x.pdf', 10, 'application/pdf', $2::uuid, $3::uuid)`;
    expect(await sqlState(q(insert, [f.folder, f.lead, posts[0].id]))).toBe("42501");
    // Without a post it goes in, while the unlock is live.
    expect(await sqlState(q(insert, [f.folder, f.lead, null]))).toBeUndefined();
    await db.query("delete from public.sensitive_unlocks");
    expect(await sqlState(q(insert, [f.folder, f.lead, null]))).toBe("42501");
  });

  it("deleting a files row and uploading an object need a live unlock", async () => {
    const q = await aal2(f.lead);
    const path = `${f.folder}/${crypto.randomUUID()}-new.pdf`;
    const upload = () => q("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, path]);
    expect(await sqlState(upload())).toBe("42501");
    const before = await q("delete from public.files where id = $1 returning id", [f.fileA]);
    expect(before).toHaveLength(0);

    await unlock(f.lead, f.folder);
    expect(await sqlState(upload())).toBeUndefined();
    // files_sensitive_select (part 2) also needs a recorded open in this unlock.
    await q("select portal.log_sensitive_access('folder_open', $1)", [f.folder]);
    const after = await q("delete from public.files where id = $1 returning id", [f.fileA]);
    expect(after).toHaveLength(1);
  });

  it("guard_ministry_plan refuses a file_id in a sensitive folder with 22023", async () => {
    // authenticated has no update on ministry_plans (20261220000100), so a trusted writer tries it.
    expect(
      await sqlState(
        db.query("update public.ministry_plans set file_id = $1 where ministry_id = $2", [f.fileA, f.altar]),
      ),
    ).toBe("22023");
  });
});

describe("two-step for sensitive-ministry members", () => {
  it("mfa_satisfied is false for an Altar Call staff member at aal1 and true at aal2", async () => {
    const aal1 = await asUser(db, f.team, { aal: "aal1" });
    expect(await bool(aal1, "portal.mfa_satisfied()")).toBe(false);
    expect(await bool(await aal2(f.team), "portal.mfa_satisfied()")).toBe(true);
    // A Hospitality member and a staff non-member are unaffected.
    expect(await bool(await asUser(db, f.hospitalityMember), "portal.mfa_satisfied()")).toBe(true);
    expect(await bool(await asUser(db, f.staffOutsider), "portal.mfa_satisfied()")).toBe(true);
  });

  it("my_access().sensitive_member is true for Altar Call members only, and false for everyone once the flag is off", async () => {
    const member = async (who: string) => {
      const rows = await (await asUser(db, who))<{ sensitive_member: boolean }>(
        "select sensitive_member from portal.my_access()",
      );
      return rows[0].sensitive_member;
    };
    expect(await member(f.lead)).toBe(true);
    expect(await member(f.team)).toBe(true);
    for (const who of [f.pending, f.suspended, f.leadership, f.contentAdmin, f.superAdmin, f.staffOutsider, f.hospitalityMember]) {
      expect(await member(who)).toBe(false);
    }
    const sa = await aal2(f.superAdmin);
    await sa("select portal.set_folder_sensitive($1, false)", [f.folder]);
    await sa("select portal.set_folder_sensitive($1, false)", [f.emptyFolder]);
    expect(await member(f.lead)).toBe(false);
    expect(await member(f.team)).toBe(false);
  });
});

describe("grants", () => {
  const NEW_FUNCTIONS = [
    "portal.current_session_id()",
    "portal.sensitive_unlock_window()",
    "portal.folder_is_sensitive(uuid)",
    "portal.ministry_has_sensitive_folder(uuid)",
    "portal.current_unlock(uuid)",
    "portal.current_unlock_until(uuid)",
    "portal.can_open_sensitive(uuid)",
    "portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid)",
    "portal.sensitive_factor_ready(uuid, uuid)",
    "portal.can_manage_sensitive()",
    "portal.lock_my_sensitive_folders()",
    "portal.lock_my_session_sensitive_folders()",
    "portal.set_folder_sensitive(uuid, boolean)",
    "portal.guard_folder_sensitive()",
    "portal.guard_sensitive_membership()",
  ];

  it("anon can execute none of the new functions; authenticated can't grant an unlock", async () => {
    for (const fn of NEW_FUNCTIONS) {
      const { rows } = await db.query<{ can: boolean }>(
        "select has_function_privilege('anon', $1, 'execute') as can",
        [fn],
      );
      expect(rows[0].can, fn).toBe(false);
    }
    const { rows } = await db.query<{ authed: boolean; service: boolean }>(
      `select has_function_privilege('authenticated', 'portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid)', 'execute') as authed,
              has_function_privilege('service_role', 'portal.grant_sensitive_unlock(uuid, uuid, uuid, uuid)', 'execute') as service`,
    );
    expect(rows[0]).toEqual({ authed: false, service: true });
  });

  it("authenticated can call the helpers the policies and the invoker guards need", async () => {
    for (const fn of [
      "portal.folder_is_sensitive(uuid)",
      "portal.ministry_has_sensitive_folder(uuid)",
      "portal.current_unlock(uuid)",
      "portal.current_unlock_until(uuid)",
      "portal.can_open_sensitive(uuid)",
      "portal.lock_my_sensitive_folders()",
      "portal.lock_my_session_sensitive_folders()",
      "portal.can_manage_sensitive()",
      "portal.set_folder_sensitive(uuid, boolean)",
      "portal.my_access()",
    ]) {
      const { rows } = await db.query<{ can: boolean }>(
        "select has_function_privilege('authenticated', $1, 'execute') as can",
        [fn],
      );
      expect(rows[0].can, fn).toBe(true);
    }
  });

  it("part 1's six restrictive policies exist (the full list is pinned in sensitive-record.test.ts)", async () => {
    const { rows } = await db.query<{ policyname: string; permissive: string }>(
      `select policyname, permissive from pg_policies
        where policyname = any($1::text[]) order by policyname`,
      [
        [
          "files_sensitive_delete",
          "files_sensitive_insert",
          "folders_sensitive_delete",
          "folders_sensitive_select",
          "folders_sensitive_write",
          "portal_files_sensitive_insert",
        ],
      ],
    );
    expect(rows).toEqual([
      { policyname: "files_sensitive_delete", permissive: "RESTRICTIVE" },
      { policyname: "files_sensitive_insert", permissive: "RESTRICTIVE" },
      { policyname: "folders_sensitive_delete", permissive: "RESTRICTIVE" },
      { policyname: "folders_sensitive_select", permissive: "RESTRICTIVE" },
      { policyname: "folders_sensitive_write", permissive: "RESTRICTIVE" },
      { policyname: "portal_files_sensitive_insert", permissive: "RESTRICTIVE" },
    ]);
  });
});
