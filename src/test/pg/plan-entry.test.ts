import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb, type Query } from "./db";

// Migration 20261220000300: admins at aal2 enter a ministry's plan from its Word
// form. They save and submit for any ministry that writes a plan; the snapshot
// records that it was entered for the ministry.

type ChurchRole = "super_admin" | "admin" | "leadership" | "staff" | "member";

const FAR = "2999-01-01";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, opts: { role?: ChurchRole; approver?: boolean } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = 'approved', church_role = $2::church_role,
            mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership')
              then $3::date end,
            approves_plans = $4
      where id = $1`,
    [rows[0].id, role, FAR, opts.approver ?? false],
  );
  return rows[0].id;
}

async function ministry(name: string): Promise<string> {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $2) returning id",
    [slug, name],
  );
  return rows[0].id;
}

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3::ministry_role)",
    [ministryId, profileId, role],
  );
}

async function caught(promise: Promise<unknown>): Promise<{ code?: string }> {
  try {
    await promise;
  } catch (error) {
    return error as { code?: string };
  }
  return {};
}

const SAVE = "select portal.save_plan_draft($1, $2::jsonb, $3) as r";
const SUBMIT = "select portal.submit_plan($1, $2, $3::jsonb) as r";

async function save(q: Query, m: string, content: unknown, revision: number): Promise<number> {
  const [{ r }] = await q<{ r: number }>(SAVE, [m, JSON.stringify(content), revision]);
  return r;
}

async function submit(q: Query, m: string, revision: number, content: unknown = {}): Promise<string> {
  const [{ r }] = await q<{ r: string }>(SUBMIT, [m, revision, JSON.stringify(content)]);
  return r;
}

type Snapshot = { submitted_by: string | null; entered_for_ministry: boolean; round: string };

async function snapshot(id: string): Promise<Snapshot> {
  const { rows } = await db.query<Snapshot>(
    "select submitted_by, entered_for_ministry, round::text from public.plan_snapshots where id = $1",
    [id],
  );
  return rows[0];
}

/** A planning ministry with a lead and a team member, plus an admin who belongs to none. */
async function setup() {
  const youth = await ministry("Youth");
  const lead = await person("lead@kclc.test");
  const member = await person("member@kclc.test");
  await join(youth, lead, "lead");
  await join(youth, member, "team");
  const admin = await person("admin@kclc.test", { role: "admin" });
  return { youth, lead, member, admin };
}

describe("admins enter a plan from its Word form", () => {
  it("an admin at aal2 outside the ministry saves and submits; the snapshot is marked entered", async () => {
    const { youth, admin } = await setup();
    const q = await asUser(db, admin, { aal: "aal2" });
    expect(await save(q, youth, { purpose: "From the Word form" }, 0)).toBe(1);
    const id = await submit(q, youth, 1, { purpose: "From the Word form" });
    const snap = await snapshot(id);
    expect(snap).toEqual({ submitted_by: admin, entered_for_ministry: true, round: "initial" });
    const { rows } = await db.query<{ status: string; review_state: string; draft_saved_by: string }>(
      "select status::text, review_state::text, draft_saved_by from public.ministry_plans where ministry_id = $1",
      [youth],
    );
    expect(rows[0]).toEqual({ status: "initial", review_state: "with_reviewers", draft_saved_by: admin });
    const audit = await db.query<{ actor_id: string }>("select actor_id from public.audit_log where action = 'plan.submit'");
    expect(audit.rows).toEqual([{ actor_id: admin }]);
  });

  it("a super admin at aal2 can enter too", async () => {
    const { youth } = await setup();
    const boss = await person("boss@kclc.test", { role: "super_admin" });
    const q = await asUser(db, boss, { aal: "aal2" });
    expect(await save(q, youth, {}, 0)).toBe(1);
    expect((await snapshot(await submit(q, youth, 1))).entered_for_ministry).toBe(true);
  });

  it("the same admin at aal1 is refused with 42501", async () => {
    const { youth, admin } = await setup();
    const q = await asUser(db, admin, { aal: "aal1" });
    expect((await caught(save(q, youth, {}, 0))).code).toBe("42501");
    await save(await asUser(db, admin, { aal: "aal2" }), youth, {}, 0);
    expect((await caught(submit(q, youth, 1))).code).toBe("42501");
  });

  it("leadership at aal2 who isn't an admin is refused", async () => {
    const { youth } = await setup();
    const pastor = await person("pastor@kclc.test", { role: "leadership", approver: true });
    const q = await asUser(db, pastor, { aal: "aal2" });
    expect((await caught(save(q, youth, {}, 0))).code).toBe("42501");
    expect((await caught(submit(q, youth, 0))).code).toBe("42501");
  });

  it("a lead's own submit is not marked entered", async () => {
    const { youth, lead } = await setup();
    const q = await asUser(db, lead);
    await save(q, youth, {}, 0);
    expect((await snapshot(await submit(q, youth, 1))).entered_for_ministry).toBe(false);
  });

  it("an admin who is a team member (not the lead) submits through the admin route, marked entered", async () => {
    const { youth } = await setup();
    const admin = await person("teamadmin@kclc.test", { role: "admin" });
    await join(youth, admin, "team");
    expect((await caught(submit(await asUser(db, admin), youth, 0))).code).toBe("42501");
    const q = await asUser(db, admin, { aal: "aal2" });
    expect((await snapshot(await submit(q, youth, 0))).entered_for_ministry).toBe(true);
  });

  it("an admin who leads the ministry submits as its lead, not marked entered", async () => {
    const { youth } = await setup();
    const admin = await person("leadadmin@kclc.test", { role: "admin" });
    await join(youth, admin, "lead");
    const q = await asUser(db, admin, { aal: "aal2" });
    expect((await snapshot(await submit(q, youth, 0))).entered_for_ministry).toBe(false);
  });

  it("an admin can't save for a ministry that doesn't write a plan (55000)", async () => {
    const { admin } = await setup();
    const target = await ministry("Quiet");
    await db.query("update public.ministries set writes_plan = false where id = $1", [target]);
    const q = await asUser(db, admin, { aal: "aal2" });
    expect((await caught(save(q, target, {}, 0))).code).toBe("55000");
    expect((await caught(submit(q, target, 0))).code).toBe("55000");
  });

  it("an admin can't save or submit a Final plan (55000)", async () => {
    const { youth, lead, admin } = await setup();
    const lq = await asUser(db, lead);
    await save(lq, youth, {}, 0);
    const id = await submit(lq, youth, 1);
    const pastor = await person("pastor@kclc.test", { role: "leadership", approver: true });
    await (await asUser(db, pastor))("select portal.finalize_plan($1, $2)", [youth, id]);
    const q = await asUser(db, admin, { aal: "aal2" });
    expect((await caught(save(q, youth, {}, 1))).code).toBe("55000");
    expect((await caught(submit(q, youth, 1))).code).toBe("55000");
  });

  it("an admin's stale revision is refused with 40001", async () => {
    const { youth, admin, member } = await setup();
    await save(await asUser(db, member), youth, {}, 0);
    expect((await caught(save(await asUser(db, admin, { aal: "aal2" }), youth, {}, 0))).code).toBe("40001");
  });

  it("an admin's oversized draft is refused with 22001", async () => {
    const { youth, admin } = await setup();
    const big = { purpose: "x".repeat(200_001) };
    expect((await caught(save(await asUser(db, admin, { aal: "aal2" }), youth, big, 0))).code).toBe("22001");
  });

  it("staff outside the ministry are still refused", async () => {
    const { youth } = await setup();
    const stranger = await person("stranger@kclc.test");
    expect((await caught(save(await asUser(db, stranger, { aal: "aal2" }), youth, {}, 0))).code).toBe("42501");
  });

  it("existing snapshots default to not entered, and authenticated can read the column", async () => {
    const { youth, lead, admin } = await setup();
    const q = await asUser(db, lead);
    await save(q, youth, {}, 0);
    await submit(q, youth, 1);
    const rows = await (await asUser(db, admin, { aal: "aal2" }))<{ entered_for_ministry: boolean }>(
      "select entered_for_ministry from public.plan_snapshots where ministry_id = $1",
      [youth],
    );
    expect(rows).toEqual([{ entered_for_ministry: false }]);
  });
});
