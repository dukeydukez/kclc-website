import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applyMigrationsFrom, asService, asUser, createTestDb, type Query } from "./db";

// Migration 20261220000100: the plan written in the portal. Drafts, snapshots,
// approvers who mark Final, the plan dates, and the RPCs that change them.

type ChurchRole = "super_admin" | "admin" | "leadership" | "staff" | "member";

const DOCS = "20261220000100";
const FAR = "2999-01-01";
const BUILD_TIMEOUT = 20_000;

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(
  email: string,
  opts: { role?: ChurchRole; status?: string; approver?: boolean } = {},
): Promise<string> {
  const role = opts.role ?? "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = $3::account_status, church_role = $2::church_role,
            mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership')
              then $4::date end,
            approves_plans = $5
      where id = $1`,
    [rows[0].id, role, opts.status ?? "approved", FAR, opts.approver ?? false],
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

async function join(ministryId: string, profileId: string, role: "lead" | "member"): Promise<void> {
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3::ministry_role)",
    [ministryId, profileId, role === "lead" ? "lead" : "team"],
  );
}

async function caught(promise: Promise<unknown>): Promise<{ code?: string; message?: string }> {
  try {
    await promise;
  } catch (error) {
    return error as { code?: string; message?: string };
  }
  return {};
}

type Plan = {
  status: string;
  review_state: string;
  content: unknown;
  revision: number;
  draft_saved_by: string | null;
  submitted_at: string | null;
  finalized_at: string | null;
  finalized_by: string | null;
};

async function plan(ministryId: string): Promise<Plan> {
  const { rows } = await db.query<Plan>(
    `select status::text, review_state::text, content, revision, draft_saved_by,
            submitted_at::text, finalized_at::text, finalized_by
       from public.ministry_plans where ministry_id = $1`,
    [ministryId],
  );
  return rows[0];
}

type Audit = { actor_id: string | null; action: string; target_type: string; target_id: string | null; detail: Record<string, unknown> };

async function audits(action: string): Promise<Audit[]> {
  const { rows } = await db.query<Audit>(
    "select actor_id, action, target_type, target_id, detail from public.audit_log where action = $1 order by id",
    [action],
  );
  return rows;
}

const SAVE = "select portal.save_plan_draft($1, $2::jsonb, $3) as r";
const SUBMIT = "select portal.submit_plan($1, $2, $3::jsonb) as r";
const FINALIZE = "select portal.finalize_plan($1, $2)";
const REOPEN = "select portal.reopen_plan($1, $2)";

async function save(q: Query, m: string, content: unknown, revision: number): Promise<number> {
  const [{ r }] = await q<{ r: number }>(SAVE, [m, JSON.stringify(content), revision]);
  return r;
}

async function submit(q: Query, m: string, revision: number, content: unknown = {}): Promise<string> {
  const [{ r }] = await q<{ r: string }>(SUBMIT, [m, revision, JSON.stringify(content)]);
  return r;
}

/** A ministry with a lead and a team member, plus an outside approver. */
async function setup() {
  const youth = await ministry("Youth");
  const lead = await person("lead@kclc.test");
  const member = await person("member@kclc.test");
  await join(youth, lead, "lead");
  await join(youth, member, "member");
  const pastor = await person("pastor@kclc.test", { role: "leadership", approver: true });
  return { youth, lead, member, pastor };
}

describe("drafts", () => {
  it("member saves a draft and the revision goes up", async () => {
    const { youth, member } = await setup();
    const q = await asUser(db, member);
    expect(await save(q, youth, { purpose: "Reach teens" }, 0)).toBe(1);
    const row = await plan(youth);
    expect(row.content).toEqual({ purpose: "Reach teens" });
    expect(row.revision).toBe(1);
    expect(row.draft_saved_by).toBe(member);
    expect(row.review_state).toBe("draft");
    expect(row.status).toBe("not_started");
  });

  it("a stale revision is refused with 40001", async () => {
    const { youth, member, lead } = await setup();
    await save(await asUser(db, member), youth, { a: 1 }, 0);
    const error = await caught((await asUser(db, lead))(SAVE, [youth, JSON.stringify({ a: 2 }), 0]));
    expect(error.code).toBe("40001");
    expect(error.message).toBe("plan changed elsewhere");
    expect((await plan(youth)).content).toEqual({ a: 1 });
  });

  it("staff outside the ministry can neither read nor save the plan", async () => {
    const { youth } = await setup();
    const outsider = await person("out@kclc.test");
    const q = await asUser(db, outsider);
    expect(await q("select * from public.ministry_plans where ministry_id = $1", [youth])).toHaveLength(0);
    const error = await caught(q(SAVE, [youth, "{}", 0]));
    expect(error.code).toBe("42501");
    expect(error.message).toBe("you cannot change this plan");
    expect((await plan(youth)).revision).toBe(0);
  });

  it("members, leadership and approvers read the plan; a pending member does not", async () => {
    const { youth, member } = await setup();
    const leader = await person("leader@kclc.test", { role: "leadership" });
    const approverAdmin = await person("ap@kclc.test", { role: "admin", approver: true });
    const pending = await person("pending@kclc.test", { status: "pending" });
    await join(youth, pending, "member");
    for (const id of [member, leader, approverAdmin]) {
      expect(await (await asUser(db, id))("select 1 from public.ministry_plans where ministry_id = $1", [youth])).toHaveLength(1);
    }
    expect(await (await asUser(db, pending))("select 1 from public.ministry_plans")).toHaveLength(0);
    expect((await caught((await asUser(db, pending))(SAVE, [youth, "{}", 0]))).code).toBe("42501");
  });

  it("saving is refused when the ministry does not write a plan (55000) and when the plan is Final (55000)", async () => {
    const { youth, member, lead, pastor } = await setup();
    await db.query("update public.ministries set writes_plan = false where id = $1", [youth]);
    let error = await caught((await asUser(db, member))(SAVE, [youth, "{}", 0]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("ministry does not write a plan");

    await db.query("update public.ministries set writes_plan = true where id = $1", [youth]);
    const snap = await submit(await asUser(db, lead), youth, 0);
    await (await asUser(db, pastor))(FINALIZE, [youth, snap]);
    error = await caught((await asUser(db, member))(SAVE, [youth, "{}", 0]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("plan is final");
  });

  it("content over 200,000 bytes is refused with 22001", async () => {
    const { youth, member } = await setup();
    const error = await caught((await asUser(db, member))(SAVE, [youth, JSON.stringify({ a: "x".repeat(200_000) }), 0]));
    expect(error.code).toBe("22001");
    expect(error.message).toBe("plan is too large");
    expect((await plan(youth)).revision).toBe(0);
  });

  it("a draft that isn't a JSON object is refused with 22023", async () => {
    const { youth, member } = await setup();
    const error = await caught((await asUser(db, member))(SAVE, [youth, "[1]", 0]));
    expect(error.code).toBe("22023");
    expect(error.message).toBe("invalid argument");
  });
});

describe("submit", () => {
  it("only a lead submits", async () => {
    const { youth, member, lead } = await setup();
    const qm = await asUser(db, member);
    const ql = await asUser(db, lead);
    await save(qm, youth, { a: 1 }, 0);

    const error = await caught(qm(SUBMIT, [youth, 1, "{}"]));
    expect(error.code).toBe("42501");
    expect(error.message).toBe("you cannot change this plan");

    const first = await submit(ql, youth, 1, { a: 1 });
    const { rows: s1 } = await db.query<{ id: string; number: number; round: string; content: unknown; submitted_by: string }>(
      "select id, number, round::text, content, submitted_by from public.plan_snapshots where ministry_id = $1",
      [youth],
    );
    expect(s1).toEqual([{ id: first, number: 1, round: "initial", content: { a: 1 }, submitted_by: lead }]);
    const row = await plan(youth);
    expect(row.status).toBe("initial");
    expect(row.review_state).toBe("with_reviewers");
    expect(row.submitted_at).not.toBeNull();
    expect(await audits("plan.submit")).toEqual([
      {
        actor_id: lead,
        action: "plan.submit",
        target_type: "ministry",
        target_id: youth,
        detail: { snapshot: first, number: 1, round: "initial" },
      },
    ]);

    await save(qm, youth, { a: 2 }, 1);
    const second = await submit(ql, youth, 2, { a: 2 });
    const { rows: s2 } = await db.query<{ number: number; round: string; content: unknown }>(
      "select number, round::text, content from public.plan_snapshots where id = $1",
      [second],
    );
    expect(s2).toEqual([{ number: 2, round: "revised", content: { a: 2 } }]);
    expect((await plan(youth)).status).toBe("revised");
  });

  it("a submit against a stale revision is refused with 40001", async () => {
    const { youth, member, lead } = await setup();
    await save(await asUser(db, member), youth, { a: 1 }, 0);
    expect((await caught((await asUser(db, lead))(SUBMIT, [youth, 0, "{}"]))).code).toBe("40001");
    expect(await db.query("select 1 from public.plan_snapshots")).toMatchObject({ rows: [] });
  });

  it("the snapshot keeps the submitted content; the draft is left as typed", async () => {
    const { youth, member, lead } = await setup();
    await save(await asUser(db, member), youth, { a: 1, hidden: "kept in the draft" }, 0);
    const snap = await submit(await asUser(db, lead), youth, 1, { a: 1 });
    const { rows } = await db.query<{ content: unknown }>("select content from public.plan_snapshots where id = $1", [snap]);
    expect(rows[0].content).toEqual({ a: 1 });
    const row = await plan(youth);
    expect(row.content).toEqual({ a: 1, hidden: "kept in the draft" });
    expect(row.revision).toBe(1);
  });

  it("submitted content over 200,000 bytes is refused with 22001", async () => {
    const { youth, lead } = await setup();
    const error = await caught((await asUser(db, lead))(SUBMIT, [youth, 0, JSON.stringify({ a: "x".repeat(200_000) })]));
    expect(error.code).toBe("22001");
    expect(error.message).toBe("plan is too large");
    expect((await db.query("select 1 from public.plan_snapshots")).rows).toHaveLength(0);
  });

  it("a second submit without a save in between is refused with 55000", async () => {
    const { youth, member, lead } = await setup();
    const ql = await asUser(db, lead);
    await submit(ql, youth, 0, { a: 1 });
    const error = await caught(ql(SUBMIT, [youth, 0, "{}"]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("plan is not changed");

    await save(await asUser(db, member), youth, { a: 2 }, 0);
    const second = await submit(ql, youth, 1, { a: 2 });
    const { rows } = await db.query<{ number: number; round: string }>(
      "select number, round::text from public.plan_snapshots where id = $1",
      [second],
    );
    expect(rows).toEqual([{ number: 2, round: "revised" }]);
  });

  it("saving after submit moves review_state to revising and leaves the snapshot untouched", async () => {
    const { youth, member, lead } = await setup();
    await save(await asUser(db, member), youth, { a: 1 }, 0);
    const snap = await submit(await asUser(db, lead), youth, 1, { a: 1 });
    await save(await asUser(db, member), youth, { a: 2 }, 1);
    const row = await plan(youth);
    expect(row.review_state).toBe("revising");
    expect(row.status).toBe("initial");
    const { rows } = await db.query<{ content: unknown }>("select content from public.plan_snapshots where id = $1", [snap]);
    expect(rows[0].content).toEqual({ a: 1 });
  });
});

describe("finalize", () => {
  it("only an outside approver marks the latest snapshot Final", async () => {
    const { youth, member, lead, pastor } = await setup();
    const ql = await asUser(db, lead);
    const first = await submit(ql, youth, 0);
    await save(await asUser(db, member), youth, { a: 2 }, 0);
    const latest = await submit(ql, youth, 1);

    const leader = await person("leader@kclc.test", { role: "leadership" });
    let error = await caught((await asUser(db, leader))(FINALIZE, [youth, latest]));
    expect(error.code).toBe("42501");

    const insider = await person("insider@kclc.test", { role: "leadership", approver: true });
    await join(youth, insider, "member");
    error = await caught((await asUser(db, insider))(FINALIZE, [youth, latest]));
    expect(error.code).toBe("42501");

    const qp = await asUser(db, pastor);
    error = await caught(qp(FINALIZE, [youth, first]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("snapshot is not the latest");
    expect((await plan(youth)).status).toBe("revised");

    await qp(FINALIZE, [youth, latest]);
    const row = await plan(youth);
    expect(row.status).toBe("final");
    expect(row.finalized_by).toBe(pastor);
    expect(row.finalized_at).not.toBeNull();
    expect(await audits("plan.final")).toEqual([
      {
        actor_id: pastor,
        action: "plan.final",
        target_type: "ministry",
        target_id: youth,
        detail: { snapshot: latest, number: 2 },
      },
    ]);

    error = await caught(qp(FINALIZE, [youth, latest]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("plan is final");
  });

  it("an unsubmitted plan can't be marked Final", async () => {
    const { youth, pastor } = await setup();
    const error = await caught((await asUser(db, pastor))(FINALIZE, [youth, "00000000-0000-0000-0000-000000000000"]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("plan is not submitted");
  });

  it("an approver flag on a staff profile grants nothing", async () => {
    const { youth, lead } = await setup();
    const snap = await submit(await asUser(db, lead), youth, 0);
    const staff = await person("staffer@kclc.test", { approver: true });
    expect((await caught((await asUser(db, staff))(FINALIZE, [youth, snap]))).code).toBe("42501");
    expect(await (await asUser(db, staff))("select 1 from public.ministry_plans")).toHaveLength(0);
  });

  it("an approver past their two-factor date at aal1 is refused", async () => {
    const { youth, lead, pastor } = await setup();
    const snap = await submit(await asUser(db, lead), youth, 0);
    await db.query("update public.profiles set mfa_required_from = '2020-01-01' where id = $1", [pastor]);
    expect((await caught((await asUser(db, pastor))(FINALIZE, [youth, snap]))).code).toBe("42501");
    await (await asUser(db, pastor, { aal: "aal2" }))(FINALIZE, [youth, snap]);
    expect((await plan(youth)).status).toBe("final");
  });

  it("a lead can never set Final", async () => {
    const { youth, lead } = await setup();
    const ql = await asUser(db, lead);
    const snap = await submit(ql, youth, 0);
    const error = await caught(ql("update public.ministry_plans set status = 'final' where ministry_id = $1", [youth]));
    expect(error.code).toBe("42501");
    expect((await caught(ql(FINALIZE, [youth, snap]))).code).toBe("42501");
    expect((await caught(ql("select portal.can_set_plan_status($1, 'final')", [youth]))).code).toBe("42501");
    expect((await plan(youth)).status).toBe("initial");
  });
});

describe("reopen", () => {
  it("an approver reopens a Final plan with a reason", async () => {
    const { youth, member, lead, pastor } = await setup();
    const ql = await asUser(db, lead);
    await submit(ql, youth, 0);
    await save(await asUser(db, member), youth, { a: 2 }, 0);
    const latest = await submit(ql, youth, 1);
    const qp = await asUser(db, pastor);

    let error = await caught(qp(REOPEN, [youth, "Board asked"]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("plan is not final");

    await qp(FINALIZE, [youth, latest]);

    for (const id of [lead, member, await person("leader@kclc.test", { role: "leadership" })]) {
      expect((await caught((await asUser(db, id))(REOPEN, [youth, "Please"]))).code).toBe("42501");
    }
    for (const reason of ["", "   ", "x".repeat(501)]) {
      error = await caught(qp(REOPEN, [youth, reason]));
      expect(error.code).toBe("22023");
      expect(error.message).toBe("invalid argument");
    }
    expect((await caught(qp(REOPEN, [youth, null]))).code).toBe("22023");

    await qp(REOPEN, [youth, "Board asked for a smaller budget"]);
    const row = await plan(youth);
    expect(row.status).toBe("revised");
    expect(row.review_state).toBe("revising");
    expect(row.finalized_at).toBeNull();
    expect(row.finalized_by).toBeNull();
    expect(await audits("plan.reopen")).toEqual([
      {
        actor_id: pastor,
        action: "plan.reopen",
        target_type: "ministry",
        target_id: youth,
        detail: { reason: "Board asked for a smaller budget", to: "revised" },
      },
    ]);
    // Drafting works again.
    expect(await save(await asUser(db, member), youth, { a: 3 }, 1)).toBe(2);
  });

  it("reopening a Final row with no snapshot goes to Not started", async () => {
    const { youth, pastor } = await setup();
    await db.query("update public.ministry_plans set status = 'final' where ministry_id = $1", [youth]);
    await (await asUser(db, pastor))(REOPEN, [youth, "Old tracker row"]);
    const row = await plan(youth);
    expect(row.status).toBe("not_started");
    expect(row.review_state).toBe("revising");
  });

  it("reopening after a single submit returns to Initial", async () => {
    const { youth, lead, pastor } = await setup();
    const snap = await submit(await asUser(db, lead), youth, 0);
    const qp = await asUser(db, pastor);
    await qp(FINALIZE, [youth, snap]);
    await qp(REOPEN, [youth, "x".repeat(500)]);
    expect((await plan(youth)).status).toBe("initial");
  });
});

describe("set_plan_approver", () => {
  const SET = "select portal.set_plan_approver($1, $2)";

  it("only an admin turns it on, only for leadership and admins, and it's audited", async () => {
    const admin = await person("admin@kclc.test", { role: "admin" });
    const leader = await person("leader@kclc.test", { role: "leadership" });
    const staff = await person("staff@kclc.test");
    const pendingLeader = await person("pl@kclc.test", { role: "leadership", status: "pending" });

    expect((await caught((await asUser(db, leader, { aal: "aal2" }))(SET, [leader, true]))).code).toBe("42501");
    // An admin still inside their two-step notice period passes can_administer() at aal1, but not this.
    expect((await caught((await asUser(db, admin))(SET, [leader, true]))).code).toBe("42501");
    const qa = await asUser(db, admin, { aal: "aal2" });
    for (const target of [staff, pendingLeader, "00000000-0000-0000-0000-000000000000"]) {
      const error = await caught(qa(SET, [target, true]));
      expect(error.code).toBe("22023");
      expect(error.message).toBe("invalid argument");
    }

    await qa(SET, [leader, true]);
    const { rows } = await db.query<{ approves_plans: boolean }>("select approves_plans from public.profiles where id = $1", [leader]);
    expect(rows[0].approves_plans).toBe(true);
    await qa(SET, [leader, false]);
    expect(await audits("plan.approver")).toEqual([
      { actor_id: admin, action: "plan.approver", target_type: "profile", target_id: leader, detail: { on: true } },
      { actor_id: admin, action: "plan.approver", target_type: "profile", target_id: leader, detail: { on: false } },
    ]);
  });

  it("nobody sets approves_plans through a profile update, a super admin included", async () => {
    const sa = await person("sa@kclc.test", { role: "super_admin" });
    const leader = await person("leader@kclc.test", { role: "leadership" });
    for (const [who, target] of [
      [leader, leader],
      [sa, leader],
    ]) {
      const error = await caught((await asUser(db, who))("update public.profiles set approves_plans = true where id = $1", [target]));
      expect(error.code).toBe("42501");
    }
    // Readable, so Admin can show the switch.
    const rows = await (await asUser(db, leader))<{ approves_plans: boolean }>(
      "select approves_plans from public.profiles where id = $1",
      [leader],
    );
    expect(rows).toEqual([{ approves_plans: false }]);
  });
});

describe("set_ministry_writes_plan", () => {
  const SET = "select portal.set_ministry_writes_plan($1, $2)";

  it("admin only, and audited", async () => {
    const youth = await ministry("Youth");
    const admin = await person("admin@kclc.test", { role: "admin" });
    const leader = await person("leader@kclc.test", { role: "leadership" });
    expect((await caught((await asUser(db, leader, { aal: "aal2" }))(SET, [youth, false]))).code).toBe("42501");
    expect((await caught((await asUser(db, admin))(SET, [youth, false]))).code).toBe("42501");
    await (await asUser(db, admin, { aal: "aal2" }))(SET, [youth, false]);
    const { rows } = await db.query<{ writes_plan: boolean }>("select writes_plan from public.ministries where id = $1", [youth]);
    expect(rows[0].writes_plan).toBe(false);
    expect(await audits("ministry.writes_plan")).toEqual([
      { actor_id: admin, action: "ministry.writes_plan", target_type: "ministry", target_id: youth, detail: { on: false } },
    ]);
  });

  it("writes_plan can't be changed by a direct ministry update", async () => {
    const youth = await ministry("Youth");
    const admin = await person("admin@kclc.test", { role: "admin" });
    const error = await caught(
      (await asUser(db, admin, { aal: "aal2" }))("update public.ministries set writes_plan = false where id = $1", [youth]),
    );
    expect(error.code).toBe("42501");
  });
});

describe("set_plan_dates", () => {
  const SET = "select portal.set_plan_dates($1, $2, $3)";

  it("Initial due is seeded to January 11, 2027 and readable by approved staff", async () => {
    const staff = await person("staff@kclc.test");
    const rows = await (await asUser(db, staff))<{ initial_due: string; revised_due: string | null; board_signoff: string | null }>(
      "select initial_due::text, revised_due::text, board_signoff::text from public.plan_dates",
    );
    expect(rows).toEqual([{ initial_due: "2027-01-11", revised_due: null, board_signoff: null }]);
    const pending = await person("p@kclc.test", { status: "pending" });
    expect(await (await asUser(db, pending))("select 1 from public.plan_dates")).toHaveLength(0);
  });

  it("only an admin at aal2 sets them (20261231000100); staff and leadership get 42501; audited", async () => {
    const staff = await person("staff@kclc.test");
    const leader = await person("leader@kclc.test", { role: "leadership" });
    const admin = await person("admin@kclc.test", { role: "admin" });
    expect((await caught((await asUser(db, staff))(SET, ["2027-01-18", null, null]))).code).toBe("42501");
    expect((await caught((await asUser(db, staff))("update public.plan_dates set initial_due = '2027-02-01'"))).code).toBe("42501");
    expect((await caught((await asUser(db, leader, { aal: "aal2" }))(SET, ["2027-01-18", null, null]))).code).toBe("42501");
    // An admin inside their two-step notice period passes can_administer() at aal1, but not this.
    expect((await caught((await asUser(db, admin))(SET, ["2027-01-18", null, null]))).code).toBe("42501");
    expect(await audits("plan.dates")).toEqual([]);

    await (await asUser(db, admin, { aal: "aal2" }))(SET, ["2027-01-18", "2027-02-15", "2027-03-01"]);
    const { rows } = await db.query<{ initial_due: string; revised_due: string; board_signoff: string; updated_by: string }>(
      "select initial_due::text, revised_due::text, board_signoff::text, updated_by from public.plan_dates",
    );
    expect(rows).toEqual([{ initial_due: "2027-01-18", revised_due: "2027-02-15", board_signoff: "2027-03-01", updated_by: admin }]);
    expect(await audits("plan.dates")).toEqual([
      {
        actor_id: admin,
        action: "plan.dates",
        target_type: "plan_dates",
        target_id: null,
        detail: {
          from: { initial_due: "2027-01-11", revised_due: null, board_signoff: null },
          to: { initial_due: "2027-01-18", revised_due: "2027-02-15", board_signoff: "2027-03-01" },
        },
      },
    ]);
    const sa = await person("sa@kclc.test", { role: "super_admin" });
    await (await asUser(db, sa, { aal: "aal2" }))(SET, [null, null, null]);
    expect((await db.query("select initial_due from public.plan_dates")).rows).toEqual([{ initial_due: null }]);
  });
});

describe("seeding", () => {
  it(
    "Pastor and Presbytery rows are seeded writes_plan = false",
    async () => {
      await db.close();
      db = await createTestDb({ before: DOCS });
      await ministry("Pastor");
      await ministry("Presbytery");
      await ministry("Worship");
      await applyMigrationsFrom(db, DOCS);
      const { rows } = await db.query<{ name: string; writes_plan: boolean }>(
        "select name, writes_plan from public.ministries order by name",
      );
      expect(rows).toEqual([
        { name: "Pastor", writes_plan: false },
        { name: "Presbytery", writes_plan: false },
        { name: "Worship", writes_plan: true },
      ]);
    },
    BUILD_TIMEOUT,
  );
});

describe("legacy rows", () => {
  it(
    "a row the old tracker moved past Not started is reset, since it has no snapshot",
    async () => {
      await db.close();
      db = await createTestDb({ before: DOCS });
      const youth = await ministry("Youth");
      const worship = await ministry("Worship");
      const service = await asService(db);
      await service("update public.ministry_plans set status = 'final' where ministry_id = $1", [youth]);
      await service("update public.ministry_plans set status = 'initial' where ministry_id = $1", [worship]);
      await applyMigrationsFrom(db, DOCS);
      const { rows } = await db.query<{ status: string; review_state: string }>(
        "select status::text, review_state::text from public.ministry_plans order by ministry_id",
      );
      expect(rows).toEqual([
        { status: "not_started", review_state: "draft" },
        { status: "not_started", review_state: "draft" },
      ]);
    },
    BUILD_TIMEOUT,
  );
});

describe("snapshots", () => {
  it("are readable by the ministry's members and reviewers, and never writable by authenticated", async () => {
    const { youth, member, lead, pastor } = await setup();
    const snap = await submit(await asUser(db, lead), youth, 0);
    const leader = await person("leader@kclc.test", { role: "leadership" });
    const outsider = await person("out@kclc.test");

    for (const id of [member, lead, pastor, leader]) {
      expect(await (await asUser(db, id))("select id from public.plan_snapshots")).toEqual([{ id: snap }]);
    }
    expect(await (await asUser(db, outsider))("select id from public.plan_snapshots")).toEqual([]);

    const ql = await asUser(db, lead);
    expect((await caught(ql("update public.plan_snapshots set content = '{}' where id = $1", [snap]))).code).toBe("42501");
    expect((await caught(ql("delete from public.plan_snapshots where id = $1", [snap]))).code).toBe("42501");
    expect(
      (
        await caught(
          ql("insert into public.plan_snapshots (ministry_id, number, round, content, content_version) values ($1, 9, 'revised', '{}', 1)", [youth]),
        )
      ).code,
    ).toBe("42501");
  });

  it("can_review_plan excludes the ministry's own members", async () => {
    const { youth, pastor } = await setup();
    const worship = await ministry("Worship");
    await join(worship, pastor, "member");
    const rows = await (await asUser(db, pastor))<{ youth: boolean; worship: boolean }>(
      "select portal.can_review_plan($1) as youth, portal.can_review_plan($2) as worship",
      [youth, worship],
    );
    expect(rows).toEqual([{ youth: true, worship: false }]);
  });
});
