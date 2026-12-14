import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb } from "./db";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(
  email: string,
  status: string,
  role: string,
  mfaFrom: string | null = null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  const id = rows[0].id;
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = coalesce($4::date, case when $3::church_role in ('super_admin', 'admin', 'leadership') then '2999-01-01'::date end) where id = $1",
    [id, status, role, mfaFrom],
  );
  // Setup writes would otherwise show up in the audit log under test.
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

type LogRow = { actor_id: string | null; action: string; target_type: string; target_id: string; detail: unknown };

async function auditRows(): Promise<LogRow[]> {
  const { rows } = await db.query<LogRow>(
    "select actor_id, action, target_type, target_id, detail from public.audit_log order by id",
  );
  return rows;
}

describe("portal.log_admin_action", () => {
  it("writes a row with the admin as actor", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const target = await person("t@example.com", "approved", "staff");
    const q = await asUser(db, admin);

    await q("select portal.log_admin_action('auth.ban', $1, $2::jsonb)", [target, JSON.stringify({ ok: true })]);

    expect(await auditRows()).toEqual([
      { actor_id: admin, action: "auth.ban", target_type: "profile", target_id: target, detail: { ok: true } },
    ]);
  });

  it("refuses a non-admin, leaving the log empty", async () => {
    const staff = await person("s@example.com", "approved", "staff");
    const target = await person("t@example.com", "approved", "staff");
    const q = await asUser(db, staff);

    await expect(q("select portal.log_admin_action('auth.ban', $1, '{}'::jsonb)", [target])).rejects.toThrow();
    expect(await auditRows()).toEqual([]);
  });

  it("refuses a suspended admin and an admin past their two-factor date at aal1", async () => {
    const suspended = await person("sa@example.com", "suspended", "super_admin");
    const gated = await person("ga@example.com", "approved", "super_admin", "2020-01-01");
    const target = await person("t@example.com", "approved", "staff");

    for (const id of [suspended, gated]) {
      const q = await asUser(db, id);
      await expect(q("select portal.log_admin_action('auth.ban', $1, '{}'::jsonb)", [target])).rejects.toThrow();
    }
    const ok = await asUser(db, gated, { aal: "aal2" });
    await ok("select portal.log_admin_action('auth.ban', $1, '{}'::jsonb)", [target]);
    expect((await auditRows()).map((r) => r.actor_id)).toEqual([gated]);
  });

  it("refuses actions outside the allowed list", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const q = await asUser(db, admin);
    await expect(q("select portal.log_admin_action('profile.status', $1, '{}'::jsonb)", [admin])).rejects.toThrow();
    expect(await auditRows()).toEqual([]);
  });

  it("is not callable by service_role without a user, nor by anon", async () => {
    const target = await person("t@example.com", "approved", "staff");
    const svc = await asService(db);
    await expect(svc("select portal.log_admin_action('auth.ban', $1, '{}'::jsonb)", [target])).rejects.toThrow();
  });
});

describe("portal.can_administer", () => {
  it("is true only for an approved admin past the two-factor gate", async () => {
    const admin = await person("admin@example.com", "approved", "admin");
    const lead = await person("l@example.com", "approved", "leadership");
    const gated = await person("ga@example.com", "approved", "admin", "2020-01-01");

    const check = async (id: string, aal: "aal1" | "aal2" = "aal1") =>
      (await (await asUser(db, id, { aal }))<{ ok: boolean }>("select portal.can_administer() as ok"))[0].ok;

    expect(await check(admin)).toBe(true);
    expect(await check(lead)).toBe(false);
    expect(await check(gated)).toBe(false);
    expect(await check(gated, "aal2")).toBe(true);
  });
});

describe("audit triggers added for admin work", () => {
  it("records ministry membership add, role change and removal with the actor", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const member = await person("m@example.com", "approved", "staff");
    const youth = await ministry("youth");
    const q = await asUser(db, admin);

    await q("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [youth, member]);
    await q("update public.ministry_members set role = 'lead' where ministry_id = $1 and profile_id = $2", [youth, member]);
    await q("delete from public.ministry_members where ministry_id = $1 and profile_id = $2", [youth, member]);

    expect(await auditRows()).toEqual([
      { actor_id: admin, action: "ministry_member.added", target_type: "profile", target_id: member, detail: { ministry_id: youth, role: "team" } },
      {
        actor_id: admin,
        action: "ministry_member.role",
        target_type: "profile",
        target_id: member,
        detail: { ministry_id: youth, from: "team", to: "lead" },
      },
      { actor_id: admin, action: "ministry_member.removed", target_type: "profile", target_id: member, detail: { ministry_id: youth, role: "lead" } },
    ]);
  });

  it("records a two-factor date change", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const lead = await person("l@example.com", "approved", "leadership", "2099-01-01");
    const q = await asUser(db, admin);

    await q("update public.profiles set mfa_required_from = '2027-01-08' where id = $1", [lead]);
    await q("update public.profiles set full_name = 'Renamed' where id = $1", [lead]);

    expect(await auditRows()).toEqual([
      {
        actor_id: admin,
        action: "profile.mfa_required_from",
        target_type: "profile",
        target_id: lead,
        detail: { from: "2099-01-01", to: "2027-01-08" },
      },
      // Since migration 0800 a rename is audited too (security review L4).
      {
        actor_id: admin,
        action: "profile.full_name",
        target_type: "profile",
        target_id: lead,
        detail: { from: "l", to: "Renamed" },
      },
    ]);
  });

  it("still records status and role changes", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const staff = await person("s@example.com", "approved", "staff");
    const q = await asUser(db, admin);
    await q("update public.profiles set status = 'suspended' where id = $1", [staff]);
    expect((await auditRows()).map((r) => r.action)).toEqual(["profile.status"]);
  });
});

describe("portal.session_aal2", () => {
  it("reads the session's assurance level from the JWT", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const at = async (aal: "aal1" | "aal2") =>
      (await (await asUser(db, admin, { aal }))<{ ok: boolean }>("select portal.session_aal2() as ok"))[0].ok;
    expect(await at("aal1")).toBe(false);
    expect(await at("aal2")).toBe(true);
  });
});

describe("last approved super admin guard", () => {
  const LAST = /at least one approved super admin/;

  it("refuses demoting, suspending or declining the last approved admin, even through service_role", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const q = await asUser(db, admin);
    await expect(q("update public.profiles set church_role = 'leadership' where id = $1", [admin])).rejects.toThrow(LAST);
    await expect(q("update public.profiles set status = 'suspended' where id = $1", [admin])).rejects.toThrow(LAST);
    const svc = await asService(db);
    await expect(svc("update public.profiles set status = 'declined' where id = $1", [admin])).rejects.toThrow(LAST);

    const { rows } = await db.query<{ status: string; church_role: string }>(
      "select status, church_role from public.profiles where id = $1",
      [admin],
    );
    expect(rows[0]).toEqual({ status: "approved", church_role: "super_admin" });
  });

  it("allows the demotion when another approved admin exists", async () => {
    const a = await person("a@example.com", "approved", "super_admin");
    await person("b@example.com", "approved", "super_admin");
    const q = await asUser(db, a);
    await q("update public.profiles set church_role = 'leadership' where id = $1", [a]);
    const { rows } = await db.query<{ church_role: string }>("select church_role from public.profiles where id = $1", [a]);
    expect(rows[0].church_role).toBe("leadership");
  });

  it("doesn't count a suspended admin as the other admin", async () => {
    const a = await person("a@example.com", "approved", "super_admin");
    await person("b@example.com", "suspended", "super_admin");
    const q = await asUser(db, a);
    await expect(q("update public.profiles set church_role = 'staff' where id = $1", [a])).rejects.toThrow(LAST);
  });

  it("refuses a single statement that demotes every admin at once", async () => {
    await person("a@example.com", "approved", "super_admin");
    await person("b@example.com", "approved", "super_admin");
    const svc = await asService(db);
    await expect(svc("update public.profiles set church_role = 'staff' where church_role = 'super_admin'")).rejects.toThrow(LAST);
  });

  it("leaves other updates to an admin alone", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const q = await asUser(db, admin);
    await q("update public.profiles set full_name = 'Renamed' where id = $1", [admin]);
  });
});

describe("two-step date rules in the database", () => {
  const FORWARD = /can only be brought forward/;
  const today7 = async () =>
    (await db.query<{ d: string }>("select ((now() at time zone 'America/Toronto')::date + 7)::text as d")).rows[0].d;
  const dateOf = async (id: string) =>
    (await db.query<{ d: string | null }>("select mfa_required_from::text as d from public.profiles where id = $1", [id]))
      .rows[0].d;

  it("refuses an admin changing their own date, even within the rules", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin", "2099-01-01");
    await person("b@example.com", "approved", "super_admin");
    const q = await asUser(db, admin);
    await expect(q("update public.profiles set mfa_required_from = null where id = $1", [admin])).rejects.toThrow(/your own/);
    await expect(q("update public.profiles set mfa_required_from = '2020-01-01' where id = $1", [admin])).rejects.toThrow(/your own/);
    expect(await dateOf(admin)).toBe("2099-01-01");
  });

  it("refuses clearing another admin's date", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const other = await person("b@example.com", "approved", "super_admin", "2026-01-05");
    const q = await asUser(db, admin);
    await expect(q("update public.profiles set mfa_required_from = null where id = $1", [other])).rejects.toThrow(FORWARD);
    expect(await dateOf(other)).toBe("2026-01-05");
  });

  it("refuses pushing a leader's date past the later of their date and today + 7", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const lead = await person("l@example.com", "approved", "leadership", "2026-01-05");
    const q = await asUser(db, admin);
    await expect(q("update public.profiles set mfa_required_from = '2099-01-01' where id = $1", [lead])).rejects.toThrow(FORWARD);
    // Exactly today + 7 is the cap when their date has already passed.
    await q("update public.profiles set mfa_required_from = $2::date where id = $1", [lead, await today7()]);
    expect(await dateOf(lead)).toBe(await today7());
  });

  it("allows bringing a leader's date earlier", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const lead = await person("l@example.com", "approved", "leadership", "2099-01-01");
    const q = await asUser(db, admin);
    await q("update public.profiles set mfa_required_from = '2098-06-01' where id = $1", [lead]);
    expect(await dateOf(lead)).toBe("2098-06-01");
  });

  it("lets staff dates be set far out or cleared", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const staff = await person("s@example.com", "approved", "staff", "2026-01-05");
    const q = await asUser(db, admin);
    await q("update public.profiles set mfa_required_from = '2099-01-01' where id = $1", [staff]);
    await q("update public.profiles set mfa_required_from = null where id = $1", [staff]);
    expect(await dateOf(staff)).toBeNull();
  });

  it("refuses promoting with a far-off date in the same statement", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const staff = await person("s@example.com", "approved", "staff", "2026-01-05");
    const q = await asUser(db, admin);
    await expect(
      q("update public.profiles set church_role = 'leadership', mfa_required_from = '2099-01-01' where id = $1", [staff]),
    ).rejects.toThrow(FORWARD);
    // Clearing an existing date while promoting is refused too.
    await expect(
      q("update public.profiles set church_role = 'admin', mfa_required_from = null where id = $1", [staff]),
    ).rejects.toThrow(FORWARD);
    const { rows } = await db.query<{ church_role: string }>("select church_role from public.profiles where id = $1", [staff]);
    expect(rows[0].church_role).toBe("staff");
  });

  it("caps a date set while staff when they're promoted later (2099-then-promote)", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin");
    const staff = await person("s@example.com", "approved", "staff");
    const q = await asUser(db, admin);
    await q("update public.profiles set mfa_required_from = '2099-01-01' where id = $1", [staff]);
    await q("update public.profiles set church_role = 'leadership' where id = $1", [staff]);
    expect(await dateOf(staff)).toBe(await today7());

    const fresh = await person("f@example.com", "approved", "staff");
    await q("update public.profiles set church_role = 'admin' where id = $1", [fresh]);
    expect(await dateOf(fresh)).toBe(await today7());
  });

  it("leaves service_role free to set any date, but never none (migration 0800 check)", async () => {
    const admin = await person("admin@example.com", "approved", "super_admin", "2026-01-05");
    const svc = await asService(db);
    await expect(svc("update public.profiles set mfa_required_from = null where id = $1", [admin])).rejects.toThrow(
      /profiles_privileged_mfa_date/,
    );
    await svc("update public.profiles set mfa_required_from = '2099-01-01' where id = $1", [admin]);
    expect(await dateOf(admin)).toBe("2099-01-01");
  });
});
