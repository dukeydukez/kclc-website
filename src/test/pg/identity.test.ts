import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

type Status = "pending" | "approved" | "declined" | "suspended";
type ChurchRole = "admin" | "leadership" | "staff" | "member";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

// Setup runs as the superuser, the way GoTrue and the dashboard would.
async function createUser(email: string, meta: Record<string, unknown> = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify(meta)],
  );
  return rows[0].id;
}

async function setProfile(
  id: string,
  fields: { status?: Status; church_role?: ChurchRole; mfa_required_from?: string | null },
): Promise<void> {
  await db.query(
    `update public.profiles set
       status = coalesce($2::account_status, status),
       church_role = coalesce($3::church_role, church_role),
       mfa_required_from = case when $4::boolean then $5::date else mfa_required_from end
     where id = $1`,
    [
      id,
      fields.status ?? null,
      fields.church_role ?? null,
      "mfa_required_from" in fields,
      fields.mfa_required_from ?? null,
    ],
  );
}

async function person(email: string, status: Status, role: ChurchRole = "staff"): Promise<string> {
  const id = await createUser(email, { full_name: email.split("@")[0] });
  await setProfile(id, { status, church_role: role });
  return id;
}

async function ministry(slug: string, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $2) returning id",
    [slug, name],
  );
  return rows[0].id;
}

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)",
    [ministryId, profileId, role],
  );
}

async function count(q: Awaited<ReturnType<typeof asUser>>, table: string): Promise<number> {
  const rows = await q<{ n: number }>(`select count(*)::int as n from ${table}`);
  return rows[0].n;
}

const ALL_TABLES = [
  "public.profiles",
  "public.ministries",
  "public.ministry_members",
  "public.audit_log",
];

describe("portal identity schema", () => {
  it("new auth user gets a pending profile with metadata", async () => {
    const id = await createUser("ada@example.com", {
      full_name: "Ada Lovelace",
      phone: "416-555-0100",
      role_title: "Youth Coordinator",
      requested_ministries: ["youth", "worship"],
    });

    const { rows } = await db.query<Record<string, unknown>>(
      "select * from public.profiles where id = $1",
      [id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: "ada@example.com",
      full_name: "Ada Lovelace",
      phone: "416-555-0100",
      role_title: "Youth Coordinator",
      requested_ministries: ["youth", "worship"],
      status: "pending",
      church_role: "staff",
      email_confirmed: false,
      mfa_required_from: null,
      directory_show_email: false,
      directory_show_phone: false,
      email_announcements: true,
      approved_by: null,
      approved_at: null,
    });

    await db.query("update auth.users set email_confirmed_at = now() where id = $1", [id]);
    const after = await db.query<{ email_confirmed: boolean }>(
      "select email_confirmed from public.profiles where id = $1",
      [id],
    );
    expect(after.rows[0].email_confirmed).toBe(true);
  });

  it("pending user reads no ministries and no profiles but their own", async () => {
    const youth = await ministry("youth", "Youth");
    const staff = await person("staff@example.com", "approved");
    await join(youth, staff, "team");
    const pending = await createUser("new@example.com", { full_name: "New Person" });

    const q = await asUser(db, pending);
    expect(await count(q, "public.ministries")).toBe(0);
    expect(await count(q, "public.ministry_members")).toBe(0);
    expect(await count(q, "public.audit_log")).toBe(0);
    const profiles = await q<{ id: string }>("select id from public.profiles");
    expect(profiles.map((p) => p.id)).toEqual([pending]);
    const [flags] = await q<{ approved: boolean }>("select portal.is_approved() as approved");
    expect(flags.approved).toBe(false);

    // A pending person can't approve themselves either.
    await q("update public.profiles set status = 'approved' where id = $1", [pending]).catch(
      () => undefined,
    );
    const { rows } = await db.query<{ status: string }>(
      "select status from public.profiles where id = $1",
      [pending],
    );
    expect(rows[0].status).toBe("pending");

    // Signed-out callers have no table privileges at all.
    const anon = await asAnon(db);
    for (const table of ALL_TABLES) {
      await expect(count(anon, table)).rejects.toThrow(/permission denied/);
    }
  });

  it("suspended user reads nothing", async () => {
    const youth = await ministry("youth", "Youth");
    const other = await person("other@example.com", "approved");
    await join(youth, other, "team");

    for (const status of ["suspended", "declined"] as const) {
      const id = await person(`${status}@example.com`, "approved");
      await join(youth, id, "lead");
      await setProfile(id, { status });

      const q = await asUser(db, id, { aal: "aal2" });
      expect(await count(q, "public.ministries")).toBe(0);
      expect(await count(q, "public.ministry_members")).toBe(0);
      expect(await count(q, "public.audit_log")).toBe(0);
      // Only their own row, so the app can read the status and sign them out.
      const profiles = await q<{ id: string }>("select id from public.profiles");
      expect(profiles.map((p) => p.id)).toEqual([id]);
      const [flags] = await q<{ member: boolean; lead: boolean }>(
        "select portal.is_member($1) as member, portal.is_lead($1) as lead",
        [youth],
      );
      expect(flags).toEqual({ member: false, lead: false });
    }
  });

  it("approved staff reads all approved profiles but cannot update another profile", async () => {
    const a = await person("a@example.com", "approved");
    const b = await person("b@example.com", "approved");
    const pending = await createUser("p@example.com", { full_name: "Pending" });

    const q = await asUser(db, a);
    const ids = (await q<{ id: string }>("select id from public.profiles")).map((r) => r.id);
    expect(ids.sort()).toEqual([a, b].sort());
    expect(ids).not.toContain(pending);

    const updated = await q("update public.profiles set full_name = 'Hacked' where id = $1 returning id", [b]);
    expect(updated).toHaveLength(0);
    const { rows } = await db.query<{ full_name: string }>(
      "select full_name from public.profiles where id = $1",
      [b],
    );
    expect(rows[0].full_name).toBe("b");

    await expect(q("delete from public.profiles where id = $1", [b])).rejects.toThrow(
      /permission denied/,
    );
  });

  it("staff cannot raise their own church_role or status", async () => {
    const id = await person("s@example.com", "approved");
    const q = await asUser(db, id);

    await expect(
      q("update public.profiles set church_role = 'admin' where id = $1", [id]),
    ).rejects.toThrow();
    await expect(
      q("update public.profiles set status = 'suspended' where id = $1", [id]),
    ).rejects.toThrow();
    await expect(
      q("update public.profiles set mfa_required_from = null, approved_by = $1 where id = $1", [id]),
    ).rejects.toThrow();

    // Contact and directory fields are theirs to change.
    const ok = await q(
      `update public.profiles
         set phone = '647-555-0199', directory_show_phone = true, email_announcements = false
       where id = $1 returning id`,
      [id],
    );
    expect(ok).toHaveLength(1);

    const { rows } = await db.query<{ church_role: string; status: string; phone: string }>(
      "select church_role, status, phone from public.profiles where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ church_role: "staff", status: "approved", phone: "647-555-0199" });
  });

  it("admin can approve a pending profile and an audit_log row records actor and change", async () => {
    const admin = await person("admin@example.com", "approved", "admin");
    const pending = await createUser("p@example.com", { full_name: "Pending" });

    const q = await asUser(db, admin);
    const seen = (await q<{ id: string }>("select id from public.profiles")).map((r) => r.id);
    expect(seen).toContain(pending);

    const updated = await q(
      "update public.profiles set status = 'approved', church_role = 'leadership' where id = $1 returning id",
      [pending],
    );
    expect(updated).toHaveLength(1);

    const { rows } = await db.query<{ status: string; approved_by: string; approved_at: Date | null }>(
      "select status, approved_by, approved_at from public.profiles where id = $1",
      [pending],
    );
    expect(rows[0].status).toBe("approved");
    expect(rows[0].approved_by).toBe(admin);
    expect(rows[0].approved_at).not.toBeNull();

    const log = await q<{ actor_id: string; action: string; target_type: string; target_id: string; detail: unknown }>(
      "select actor_id, action, target_type, target_id, detail from public.audit_log where target_id = $1 order by action",
      [pending],
    );
    expect(log).toEqual([
      {
        actor_id: admin,
        action: "profile.church_role",
        target_type: "profile",
        target_id: pending,
        detail: { from: "staff", to: "leadership" },
      },
      {
        actor_id: admin,
        action: "profile.status",
        target_type: "profile",
        target_id: pending,
        detail: { from: "pending", to: "approved" },
      },
    ]);

    // Nobody writes or rewrites the audit log directly, not even an admin.
    await expect(
      q("insert into public.audit_log (actor_id, action, target_type) values ($1, 'x', 'y')", [admin]),
    ).rejects.toThrow();
    await expect(q("delete from public.audit_log")).rejects.toThrow();
    await expect(q("update public.audit_log set action = 'edited'")).rejects.toThrow();
  });

  it("leadership with mfa_required_from in the past reads nothing at aal1 and reads normally at aal2", async () => {
    const youth = await ministry("youth", "Youth");
    const leader = await person("pastor@example.com", "approved", "leadership");
    await join(youth, leader, "lead");
    await setProfile(leader, { mfa_required_from: "2026-01-01" });

    const aal1 = await asUser(db, leader, { aal: "aal1" });
    for (const table of ALL_TABLES) expect(await count(aal1, table)).toBe(0);
    const [gate] = await aal1<{ ok: boolean }>("select portal.mfa_satisfied() as ok");
    expect(gate.ok).toBe(false);

    const aal2 = await asUser(db, leader, { aal: "aal2" });
    expect(await count(aal2, "public.ministries")).toBe(1);
    expect(await count(aal2, "public.ministry_members")).toBe(1);
    expect(await count(aal2, "public.profiles")).toBe(1);

    // Before the date arrives, aal1 is still fine.
    await setProfile(leader, { mfa_required_from: "2999-01-01" });
    const early = await asUser(db, leader, { aal: "aal1" });
    expect(await count(early, "public.ministries")).toBe(1);

    // Staff never need aal2.
    const staff = await person("staff@example.com", "approved");
    await setProfile(staff, { mfa_required_from: "2026-01-01" });
    const staffQ = await asUser(db, staff, { aal: "aal1" });
    expect(await count(staffQ, "public.ministries")).toBe(1);
  });

  it("lead of Youth is team in Worship: is_lead(youth)=true, is_lead(worship)=false", async () => {
    const youth = await ministry("youth", "Youth");
    const worship = await ministry("worship", "Worship");
    const other = await ministry("media", "Media");
    const id = await person("lead@example.com", "approved");
    await join(youth, id, "lead");
    await join(worship, id, "team");

    const q = await asUser(db, id);
    const [r] = await q<Record<string, boolean>>(
      `select portal.is_lead($1) as lead_youth, portal.is_lead($2) as lead_worship,
              portal.is_member($1) as member_youth, portal.is_member($2) as member_worship,
              portal.is_member($3) as member_media,
              portal.is_leadership() as leadership, portal.is_admin() as admin`,
      [youth, worship, other],
    );
    expect(r).toEqual({
      lead_youth: true,
      lead_worship: false,
      member_youth: true,
      member_worship: true,
      member_media: false,
      leadership: false,
      admin: false,
    });

    // Staff can't add themselves to a ministry.
    await expect(
      q("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'lead')", [other, id]),
    ).rejects.toThrow();
  });

  it("service role bypasses RLS", async () => {
    await ministry("youth", "Youth");
    await createUser("p@example.com");
    const svc = await asService(db);
    expect(await count(svc, "public.ministries")).toBe(1);
    expect(await count(svc, "public.profiles")).toBe(1);
  });
});
