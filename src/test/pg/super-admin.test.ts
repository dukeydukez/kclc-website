import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applyMigrationsFrom, asService, asUser, createTestDb, type Query } from "./db";

// Migration 20261215001450 adds the enum value (it has to commit before it can
// be used); 20261215001500 splits people management from content admin.
const ENUM_MIGRATION = "20261215001450";

type Role = "super_admin" | "admin" | "leadership" | "staff" | "member";
const BUCKET = "portal-files";

let db: PGlite;

afterEach(async () => {
  await db.close();
});

async function person(
  email: string,
  status: string,
  role: Role,
  mfaFrom: string | null = null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  const id = rows[0].id;
  await db.query(
    `update public.profiles
        set status = $2::account_status, church_role = $3::church_role,
            mfa_required_from = coalesce($4::date, case when $3::text in ('super_admin', 'admin', 'leadership') then '2999-01-01'::date end)
      where id = $1`,
    [id, status, role, mfaFrom],
  );
  await db.query("delete from public.audit_log");
  return id;
}

async function ministry(slug: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $1) returning id",
    [slug],
  );
  return rows[0].id;
}

async function roleOf(id: string): Promise<{ status: string; church_role: string }> {
  const { rows } = await db.query<{ status: string; church_role: string }>(
    "select status::text, church_role::text from public.profiles where id = $1",
    [id],
  );
  return rows[0];
}

const flag = async (q: Query, fn: string) => (await q<{ ok: boolean }>(`select portal.${fn}() as ok`))[0].ok;

describe("super admin helpers", () => {
  beforeEach(async () => {
    db = await createTestDb();
  });

  it("is_super_admin is true only for an approved super admin; is_admin and is_leadership still cover them", async () => {
    const sup = await person("sup@example.com", "approved", "super_admin");
    const admin = await person("admin@example.com", "approved", "admin");
    const lead = await person("lead@example.com", "approved", "leadership");
    const gone = await person("gone@example.com", "suspended", "super_admin");

    const s = await asUser(db, sup);
    expect([await flag(s, "is_super_admin"), await flag(s, "is_admin"), await flag(s, "is_leadership")]).toEqual([true, true, true]);
    expect(await flag(s, "can_manage_people")).toBe(true);
    expect(await flag(s, "can_administer")).toBe(true);

    const a = await asUser(db, admin);
    expect([await flag(a, "is_super_admin"), await flag(a, "is_admin"), await flag(a, "is_leadership")]).toEqual([false, true, true]);
    expect(await flag(a, "can_manage_people")).toBe(false);
    expect(await flag(a, "can_administer")).toBe(true);

    const l = await asUser(db, lead);
    expect([await flag(l, "is_super_admin"), await flag(l, "is_admin")]).toEqual([false, false]);

    const g = await asUser(db, gone);
    expect([await flag(g, "is_super_admin"), await flag(g, "is_admin")]).toEqual([false, false]);
  });
});

describe("people management is super admin only", () => {
  let sup: string;
  let admin: string;
  let target: string;
  let pending: string;

  beforeEach(async () => {
    db = await createTestDb();
    sup = await person("sup@example.com", "approved", "super_admin");
    admin = await person("admin@example.com", "approved", "admin");
    target = await person("t@example.com", "approved", "staff");
    pending = await person("p@example.com", "pending", "staff");
  });

  it("refuses an admin approving or declining a sign-up; a super admin can", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    // Someone else's row is out of reach (no rows); your own row's people fields raise.
    expect(await a("update public.profiles set status = 'approved' where id = $1 returning id", [pending])).toHaveLength(0);
    expect(await a("update public.profiles set status = 'declined' where id = $1 returning id", [pending])).toHaveLength(0);
    expect((await roleOf(pending)).status).toBe("pending");

    const s = await asUser(db, sup, { aal: "aal2" });
    await s("update public.profiles set status = 'approved' where id = $1", [pending]);
    expect((await roleOf(pending)).status).toBe("approved");
    await s("update public.profiles set status = 'declined' where id = $1", [target]);
    expect((await roleOf(target)).status).toBe("declined");
  });

  it("refuses an admin changing anyone's church role, their own included", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    expect(await a("update public.profiles set church_role = 'leadership' where id = $1 returning id", [target])).toHaveLength(0);
    await expect(a("update public.profiles set church_role = 'super_admin' where id = $1", [admin])).rejects.toThrow(
      /only a super admin/,
    );
    expect((await roleOf(target)).church_role).toBe("staff");
    expect((await roleOf(admin)).church_role).toBe("admin");
  });

  it("lets a super admin grant admin and super admin, with the two-step date capped", async () => {
    const s = await asUser(db, sup, { aal: "aal2" });
    await s("update public.profiles set church_role = 'admin' where id = $1", [target]);
    expect((await roleOf(target)).church_role).toBe("admin");
    const other = await person("o@example.com", "approved", "staff");
    await s("update public.profiles set church_role = 'super_admin' where id = $1", [other]);
    const { rows } = await db.query<{ church_role: string; capped: boolean }>(
      `select church_role::text, mfa_required_from <= (now() at time zone 'America/Toronto')::date + 7 as capped
         from public.profiles where id = $1`,
      [other],
    );
    expect(rows[0]).toEqual({ church_role: "super_admin", capped: true });
  });

  it("refuses an admin editing someone else's profile row at all", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    expect(await a("update public.profiles set role_title = 'Changed' where id = $1 returning id", [target])).toHaveLength(0);
    const s = await asUser(db, sup, { aal: "aal2" });
    expect(await s("update public.profiles set role_title = 'Changed' where id = $1 returning id", [target])).toHaveLength(1);
  });

  it("refuses an admin offboarding; a super admin can", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    await expect(a("select portal.offboard_person($1)", [target])).rejects.toThrow(/offboard/);
    expect((await roleOf(target)).status).toBe("approved");

    const s = await asUser(db, sup, { aal: "aal2" });
    await s("select portal.offboard_person($1)", [target]);
    expect((await roleOf(target)).status).toBe("suspended");
  });

  it("refuses an admin writing two-step reset, ban and approval email audit rows; a super admin can", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    for (const action of ["auth.mfa_reset", "auth.ban", "auth.unban", "email.approved", "email.declined"]) {
      await expect(a("select portal.log_admin_action($1, $2, '{}'::jsonb)", [action, target])).rejects.toThrow();
    }
    const s = await asUser(db, sup, { aal: "aal2" });
    await s("select portal.log_admin_action('auth.mfa_reset', $1, '{}'::jsonb)", [target]);
    const { rows } = await db.query<{ action: string; actor_id: string }>("select action, actor_id from public.audit_log");
    expect(rows).toEqual([{ action: "auth.mfa_reset", actor_id: sup }]);
  });

  it("refuses an admin changing someone's two-step date", async () => {
    const lead = await person("lead@example.com", "approved", "leadership");
    const a = await asUser(db, admin, { aal: "aal2" });
    expect(await a("update public.profiles set mfa_required_from = '2026-01-01' where id = $1 returning id", [lead])).toHaveLength(0);
    const { rows } = await db.query<{ d: string }>("select mfa_required_from::text as d from public.profiles where id = $1", [lead]);
    expect(rows[0].d).toBe("2999-01-01");
  });

  it("hides the audit log from an admin; a super admin reads it", async () => {
    await db.query("insert into public.audit_log (action, target_type) values ('test.entry', 'test')");
    const a = await asUser(db, admin, { aal: "aal2" });
    expect(await a("select id from public.audit_log")).toHaveLength(0);
    const s = await asUser(db, sup, { aal: "aal2" });
    expect(await s("select id from public.audit_log")).toHaveLength(1);
  });

  it("gives an admin no people facts and no feed revokes; a super admin gets both", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    expect(await a("select * from portal.admin_profile_facts()")).toHaveLength(0);
    await expect(a("select portal.revoke_calendar_feed($1)", [target])).rejects.toThrow();

    const s = await asUser(db, sup, { aal: "aal2" });
    expect((await s("select * from portal.admin_profile_facts()")).length).toBeGreaterThan(0);
    expect(await s<{ r: boolean }>("select portal.revoke_calendar_feed($1) as r", [target])).toEqual([{ r: false }]);
  });

  it("nobody signed in writes admin events through RPC (20261231000100); an admin's rename is audited by the trigger", async () => {
    const youth = await ministry("youth");
    const a = await asUser(db, admin, { aal: "aal2" });
    await expect(a("select portal.log_admin_event('ministry.rename', 'ministry', $1, '{}'::jsonb)", [youth])).rejects.toThrow(
      /permission denied/,
    );
    const s = await asUser(db, sup, { aal: "aal2" });
    await expect(s("select portal.log_admin_event('digest.manual_send', 'digest', null, '{}'::jsonb)")).rejects.toThrow(
      /permission denied/,
    );
    await a("update public.ministries set name = 'Youth Ministry' where id = $1", [youth]);
    const { rows } = await db.query<{ action: string; actor_id: string }>("select action, actor_id from public.audit_log order by id");
    expect(rows).toEqual([{ action: "ministry.rename", actor_id: admin }]);
  });
});

describe("content admin keeps every content power", () => {
  let admin: string;
  let staff: string;
  let youth: string;
  let a: Query;

  beforeEach(async () => {
    db = await createTestDb();
    await person("sup@example.com", "approved", "super_admin");
    admin = await person("admin@example.com", "approved", "admin");
    staff = await person("s@example.com", "approved", "staff");
    youth = await ministry("youth");
    await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [youth, staff]);
    a = await asUser(db, admin, { aal: "aal2" });
  });

  it("creates and edits folders, ministries and key dates", async () => {
    const [folder] = await a<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Youth files', $1, 'ministry') returning id",
      [youth],
    );
    expect(await a("update public.folders set name = 'Youth docs' where id = $1 returning id", [folder.id])).toHaveLength(1);
    expect(await a("insert into public.ministries (slug, name) values ('choir', 'Choir') returning id")).toHaveLength(1);
    expect(await a("update public.ministries set name = 'Youth Ministry' where id = $1 returning id", [youth])).toHaveLength(1);
    const [kd] = await a<{ id: string }>(
      "insert into public.key_dates (date, label, is_blackout) values ('2027-06-01', 'Retreat', true) returning id",
    );
    expect(await a("update public.key_dates set label = 'Retreat weekend' where id = $1 returning id", [kd.id])).toHaveLength(1);
    expect(await a("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'lead') on conflict (ministry_id, profile_id) do update set role = 'lead' returning role", [youth, staff])).toHaveLength(1);
  });

  it("deletes a file anywhere", async () => {
    const { rows: folders } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Youth files', $1, 'ministry') returning id",
      [youth],
    );
    const path = `${folders[0].id}/5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d-flyer.pdf`;
    await db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, path]);
    const { rows: files } = await db.query<{ id: string }>(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, $2, 'doc.pdf', 1024, 'application/pdf', $3) returning id`,
      [folders[0].id, path, staff],
    );
    expect(await a("delete from public.files where id = $1 returning id", [files[0].id])).toHaveLength(1);
  });

  it("confirms a proposed event", async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.events (title, starts_at, ends_at, ministry_id, status, visibility, created_by)
       values ('Youth night', '2027-02-12 19:00:00-05', '2027-02-12 21:00:00-05', $1, 'proposed', 'staff', $2)
       returning id`,
      [youth, staff],
    );
    const [row] = await a<{ status: string }>(
      "update public.events set status = 'confirmed' where id = $1 returning status::text",
      [rows[0].id],
    );
    expect(row.status).toBe("confirmed");
  });

  it("pins and edits anyone's post, church-wide included", async () => {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.posts (ministry_id, author_id, title, body) values (null, $1, 'Update', 'Body') returning id",
      [admin],
    );
    const { rows: theirs } = await db.query<{ id: string }>(
      "insert into public.posts (ministry_id, author_id, title, body) values ($1, $2, 'Theirs', 'Body') returning id",
      [youth, staff],
    );
    expect(await a("update public.posts set pinned = true where id = $1 returning id", [rows[0].id])).toHaveLength(1);
    expect(await a("update public.posts set pinned = true, body = 'Edited' where id = $1 returning id", [theirs[0].id])).toHaveLength(1);
  });
});

describe("the last approved super admin", () => {
  let sup: string;
  let admin: string;

  beforeEach(async () => {
    db = await createTestDb();
    sup = await person("sup@example.com", "approved", "super_admin");
    admin = await person("admin@example.com", "approved", "admin");
  });

  it("can't be demoted, declined or suspended, even by the service role", async () => {
    const svc = await asService(db);
    for (const sql of [
      "update public.profiles set church_role = 'admin' where id = $1",
      "update public.profiles set status = 'declined' where id = $1",
      "update public.profiles set status = 'suspended' where id = $1",
    ]) {
      await expect(svc(sql, [sup])).rejects.toThrow(/at least one approved super admin/);
    }
    expect(await roleOf(sup)).toEqual({ status: "approved", church_role: "super_admin" });
  });

  it("can't be offboarded: they can't offboard themselves, and the guard's code is 23514", async () => {
    const s = await asUser(db, sup, { aal: "aal2" });
    await expect(s("select portal.offboard_person($1)", [sup])).rejects.toThrow(/yourself/);
    expect((await roleOf(sup)).status).toBe("approved");

    let code: string | undefined;
    try {
      await (await asService(db))("update public.profiles set status = 'suspended' where id = $1", [sup]);
    } catch (err) {
      code = (err as { code?: string }).code;
    }
    expect(code).toBe("23514");
  });

  it("can be offboarded by another approved super admin, who then stays", async () => {
    const other = await person("other@example.com", "approved", "super_admin");
    const s = await asUser(db, other, { aal: "aal2" });
    await s("select portal.offboard_person($1)", [sup]);
    expect((await roleOf(sup)).status).toBe("suspended");
    await expect(
      (await asService(db))("update public.profiles set church_role = 'admin' where id = $1", [other]),
    ).rejects.toThrow(/at least one approved super admin/);
  });

  it("allows demoting a super admin when another approved one remains, and ignores admins", async () => {
    const other = await person("other@example.com", "approved", "super_admin");
    const s = await asUser(db, other, { aal: "aal2" });
    await s("update public.profiles set church_role = 'admin' where id = $1", [sup]);
    expect((await roleOf(sup)).church_role).toBe("admin");
    // The last content admin is free to go: only super admins are guarded.
    await s("update public.profiles set church_role = 'staff' where id = $1", [admin]);
    await s("update public.profiles set church_role = 'staff' where id = $1", [sup]);
    expect((await roleOf(admin)).church_role).toBe("staff");
  });

  it("doesn't count a suspended super admin as the other one", async () => {
    await person("gone@example.com", "suspended", "super_admin");
    await expect(
      (await asService(db))("update public.profiles set church_role = 'admin' where id = $1", [sup]),
    ).rejects.toThrow(/at least one approved super admin/);
  });
});

describe("two-step sign-in applies to super admins", () => {
  beforeEach(async () => {
    db = await createTestDb();
  });

  it("gates a super admin past their date at aal1, everywhere", async () => {
    const sup = await person("sup@example.com", "approved", "super_admin", "2020-01-01");
    const q = await asUser(db, sup);
    expect(await flag(q, "mfa_satisfied")).toBe(false);
    expect(await flag(q, "can_manage_people")).toBe(false);
    expect(await flag(q, "can_administer")).toBe(false);
    expect(await q("select id from public.ministries")).toHaveLength(0);

    const q2 = await asUser(db, sup, { aal: "aal2" });
    expect(await flag(q2, "can_manage_people")).toBe(true);
  });

  it("refuses a super admin row with no two-step date (the 0800 check)", async () => {
    const id = await person("sup@example.com", "approved", "super_admin");
    await expect(db.query("update public.profiles set mfa_required_from = null where id = $1", [id])).rejects.toThrow(
      /profiles_privileged_mfa_date/,
    );
  });

  it("caps the date when someone is promoted to super admin, and refuses pushing it later", async () => {
    const sup = await person("sup@example.com", "approved", "super_admin");
    const staff = await person("s@example.com", "approved", "staff", "2099-01-01");
    const s = await asUser(db, sup, { aal: "aal2" });
    await s("update public.profiles set church_role = 'super_admin' where id = $1", [staff]);
    const { rows } = await db.query<{ capped: boolean }>(
      "select mfa_required_from <= (now() at time zone 'America/Toronto')::date + 7 as capped from public.profiles where id = $1",
      [staff],
    );
    expect(rows[0].capped).toBe(true);
    await expect(s("update public.profiles set mfa_required_from = '2099-01-01' where id = $1", [staff])).rejects.toThrow(
      /brought forward/,
    );
    await expect(s("update public.profiles set mfa_required_from = '2026-01-01' where id = $1", [sup])).rejects.toThrow(
      /your own two-step/,
    );
  });
});

describe("bootstrap: the earliest approved admin becomes the super admin", () => {
  async function staged(): Promise<void> {
    db = await createTestDb({ before: ENUM_MIGRATION });
  }

  async function oldPerson(email: string, status: string, role: string, createdAt: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "insert into auth.users (email, raw_user_meta_data) values ($1, '{}'::jsonb) returning id",
      [email],
    );
    const id = rows[0].id;
    await db.query(
      `update public.profiles
          set status = $2::account_status, church_role = $3::church_role, created_at = $4::timestamptz,
              mfa_required_from = case when $3 in ('admin', 'leadership') then '2027-01-01'::date end
        where id = $1`,
      [id, status, role, createdAt],
    );
    return id;
  }

  it("promotes only the earliest-created approved admin", async () => {
    await staged();
    const second = await oldPerson("second@example.com", "approved", "admin", "2026-12-02T00:00:00Z");
    const first = await oldPerson("first@example.com", "approved", "admin", "2026-12-01T00:00:00Z");
    const olderSuspended = await oldPerson("old@example.com", "suspended", "admin", "2026-11-01T00:00:00Z");
    const olderLead = await oldPerson("lead@example.com", "approved", "leadership", "2026-10-01T00:00:00Z");
    await db.query("delete from public.audit_log");
    await applyMigrationsFrom(db, ENUM_MIGRATION);

    expect((await roleOf(first)).church_role).toBe("super_admin");
    expect((await roleOf(second)).church_role).toBe("admin");
    expect((await roleOf(olderSuspended)).church_role).toBe("admin");
    expect((await roleOf(olderLead)).church_role).toBe("leadership");
    const { rows } = await db.query<{ detail: unknown }>(
      "select detail from public.audit_log where action = 'profile.church_role' and target_id = $1",
      [first],
    );
    expect(rows).toEqual([{ detail: { from: "admin", to: "super_admin" } }]);
  });

  it("does nothing when there are no approved admins", async () => {
    await staged();
    const lead = await oldPerson("lead@example.com", "approved", "leadership", "2026-10-01T00:00:00Z");
    await applyMigrationsFrom(db, ENUM_MIGRATION);
    expect((await roleOf(lead)).church_role).toBe("leadership");
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.profiles where church_role = 'super_admin'",
    );
    expect(rows[0].n).toBe(0);
  });
});

describe("people data a content admin can't read", () => {
  let sup: string;
  let admin: string;
  let staff: string;
  let open: string;
  let hidden: string;
  let others: Record<"pending" | "declined" | "suspended", string>;

  type Contact = { email: string | null; phone: string | null };
  const contact = (q: Query, id: string) => q<Contact>("select email, phone from portal.profile_contact($1)", [id]);
  const visibleIds = async (q: Query) =>
    (await q<{ id: string }>("select id from public.profiles")).map((r) => r.id).sort();

  beforeEach(async () => {
    db = await createTestDb();
    sup = await person("sup@example.com", "approved", "super_admin");
    admin = await person("admin@example.com", "approved", "admin");
    staff = await person("staff@example.com", "approved", "staff");
    open = await person("open@example.com", "approved", "staff");
    hidden = await person("hidden@example.com", "approved", "staff");
    others = {
      pending: await person("pending@example.com", "pending", "staff"),
      declined: await person("declined@example.com", "declined", "staff"),
      suspended: await person("suspended@example.com", "suspended", "staff"),
    };
    await db.query("update public.profiles set phone = '416-555-0123'");
    await db.query("update public.profiles set directory_show_email = true, directory_show_phone = true where id = $1", [open]);
  });

  it("hides pending, declined and suspended profiles from a content admin, exactly as from staff", async () => {
    const approved = [sup, admin, staff, open, hidden].sort();
    const a = await asUser(db, admin, { aal: "aal2" });
    const s = await asUser(db, staff);
    expect(await visibleIds(a)).toEqual(approved);
    expect(await visibleIds(s)).toEqual(approved);
  });

  it("shows a super admin every profile", async () => {
    const q = await asUser(db, sup, { aal: "aal2" });
    expect(await visibleIds(q)).toEqual([sup, admin, staff, open, hidden, ...Object.values(others)].sort());
  });

  it("gives a content admin no contact for pending, declined or suspended people; a super admin gets it", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    const s = await asUser(db, sup, { aal: "aal2" });
    for (const [status, id] of Object.entries(others)) {
      expect(await contact(a, id), status).toEqual([]);
      expect(await contact(s, id), status).toEqual([{ email: `${status}@example.com`, phone: "416-555-0123" }]);
    }
  });

  it("gives a content admin the staff directory rules for approved people: opt-ins and self only", async () => {
    const a = await asUser(db, admin, { aal: "aal2" });
    const s = await asUser(db, staff);
    for (const q of [a, s]) {
      expect(await contact(q, open)).toEqual([{ email: "open@example.com", phone: "416-555-0123" }]);
      expect(await contact(q, hidden)).toEqual([{ email: null, phone: null }]);
    }
    expect(await contact(a, admin)).toEqual([{ email: "admin@example.com", phone: "416-555-0123" }]);
    expect(await contact(await asUser(db, sup, { aal: "aal2" }), hidden)).toEqual([
      { email: "hidden@example.com", phone: "416-555-0123" },
    ]);
  });

  it("gives a content admin the same directory as staff, and a super admin every field", async () => {
    const rows = async (q: Query) =>
      (await q<{ profile_id: string; email: string | null }>("select profile_id, email from portal.directory_contacts() order by profile_id"));
    const a = await rows(await asUser(db, admin, { aal: "aal2" }));
    const s = await rows(await asUser(db, staff));
    const strip = (r: { profile_id: string; email: string | null }[], self: string) => r.filter((x) => x.profile_id !== self);
    expect(strip(a, admin).filter((x) => x.profile_id !== staff)).toEqual(strip(s, staff).filter((x) => x.profile_id !== admin));
    expect(a.find((x) => x.profile_id === hidden)?.email).toBeNull();
    const sup_ = await rows(await asUser(db, sup, { aal: "aal2" }));
    expect(sup_.find((x) => x.profile_id === hidden)?.email).toBe("hidden@example.com");
  });
});
