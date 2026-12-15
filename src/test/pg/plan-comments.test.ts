import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

// Migration 20261220000200: section comments and offline notes on ministry plans.

type ChurchRole = "super_admin" | "admin" | "leadership" | "staff" | "member";

const FAR = "2999-01-01";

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

type NewComment = {
  ministry: string;
  section?: number;
  body?: string;
  parent?: string | null;
  snapshot?: string | null;
  kind?: "comment" | "offline_note";
  discussedOn?: string | null;
  author?: string;
};

const INSERT = `insert into public.plan_comments
    (ministry_id, section, body, parent_id, snapshot_id, kind, discussed_on)
  values ($1, $2, $3, $4, $5, $6::plan_comment_kind, $7::date)
  returning id`;

const INSERT_AS = `insert into public.plan_comments
    (ministry_id, section, body, parent_id, kind, author_id)
  values ($1, $2, $3, $4, $5::plan_comment_kind, $6)
  returning id`;

const RESOLVE = "select portal.resolve_plan_comment($1, $2)";

async function comment(q: Query, c: NewComment): Promise<string> {
  const [{ id }] = await q<{ id: string }>(INSERT, [
    c.ministry,
    c.section ?? 1,
    c.body ?? "A thought",
    c.parent ?? null,
    c.snapshot ?? null,
    c.kind ?? "comment",
    c.discussedOn ?? null,
  ]);
  return id;
}

type Row = { id: string; author_id: string; resolved_at: string | null; resolved_by: string | null };

async function row(id: string): Promise<Row> {
  const { rows } = await db.query<Row>(
    "select id, author_id, resolved_at::text, resolved_by from public.plan_comments where id = $1",
    [id],
  );
  return rows[0];
}

/** A ministry with a lead and a team member, an outside approver and outside staff. */
async function setup() {
  const youth = await ministry("Youth");
  const lead = await person("lead@kclc.test");
  const member = await person("member@kclc.test");
  await join(youth, lead, "lead");
  await join(youth, member, "member");
  const pastor = await person("pastor@kclc.test", { role: "leadership", approver: true });
  const outsider = await person("out@kclc.test");
  return { youth, lead, member, pastor, outsider };
}

describe("writing and reading comments", () => {
  it("a reviewer comments on a section; a member of the ministry replies; outside staff can neither read nor write", async () => {
    const { youth, member, pastor, outsider } = await setup();
    const qp = await asUser(db, pastor);
    const root = await comment(qp, { ministry: youth, section: 3, body: "Who runs this?" });
    expect((await row(root)).author_id).toBe(pastor);

    const qm = await asUser(db, member);
    expect(await qm("select id from public.plan_comments where ministry_id = $1", [youth])).toEqual([{ id: root }]);
    const reply = await comment(qm, { ministry: youth, section: 3, parent: root, body: "Our lead does." });
    expect((await row(reply)).author_id).toBe(member);

    const qo = await asUser(db, outsider);
    expect(await qo("select 1 from public.plan_comments")).toHaveLength(0);
    let error = await caught(comment(qo, { ministry: youth, section: 3 }));
    expect(error.code).toBe("42501");
    error = await caught(comment(qo, { ministry: youth, section: 3, parent: root }));
    expect(error.code).toBe("42501");
    const { rows: all } = await db.query<{ id: string }>("select id from public.plan_comments order by created_at, id");
    expect(all.map((r) => r.id).sort()).toEqual([root, reply].sort());
  });

  it("leadership and approvers read every ministry's comments; anon and pending people read none", async () => {
    const { youth, member, pastor } = await setup();
    const root = await comment(await asUser(db, member), { ministry: youth, section: 0 });
    const leader = await person("leader@kclc.test", { role: "leadership" });
    const approverAdmin = await person("ap@kclc.test", { role: "admin", approver: true });
    const pending = await person("pending@kclc.test", { status: "pending" });
    await join(youth, pending, "member");
    for (const id of [pastor, leader, approverAdmin]) {
      expect(await (await asUser(db, id))("select id from public.plan_comments")).toEqual([{ id: root }]);
    }
    expect(await (await asUser(db, pending))("select 1 from public.plan_comments")).toHaveLength(0);
    expect((await caught(comment(await asUser(db, pending), { ministry: youth }))).code).toBe("42501");
    expect((await caught((await asAnon(db))("select 1 from public.plan_comments"))).code).toBe("42501");
  });

  it("a reviewer who is a member of the ministry comments as a member, not a reviewer", async () => {
    const { youth, pastor } = await setup();
    await join(youth, pastor, "member");
    const qp = await asUser(db, pastor);
    await comment(qp, { ministry: youth });
    const error = await caught(comment(qp, { ministry: youth, kind: "offline_note", discussedOn: "2026-12-10" }));
    expect(error.code).toBe("42501");
  });

  it("an approver past their two-factor date at aal1 can neither read nor write", async () => {
    const { youth, member, pastor } = await setup();
    const own = await comment(await asUser(db, member), { ministry: youth });
    await db.query("update public.profiles set mfa_required_from = '2020-01-01' where id = $1", [pastor]);
    const q1 = await asUser(db, pastor);
    expect(await q1("select 1 from public.plan_comments")).toHaveLength(0);
    expect((await caught(comment(q1, { ministry: youth }))).code).toBe("42501");
    const q2 = await asUser(db, pastor, { aal: "aal2" });
    expect(await q2("select id from public.plan_comments")).toEqual([{ id: own }]);
    await comment(q2, { ministry: youth });
  });

  it("a body must be 1 to 4,000 characters and a section 0 to 10 (23514)", async () => {
    const { youth, member } = await setup();
    const qm = await asUser(db, member);
    expect((await caught(comment(qm, { ministry: youth, body: "" }))).code).toBe("23514");
    expect((await caught(comment(qm, { ministry: youth, body: "x".repeat(4001) }))).code).toBe("23514");
    expect((await caught(comment(qm, { ministry: youth, section: 11 }))).code).toBe("23514");
    expect((await caught(comment(qm, { ministry: youth, section: -1 }))).code).toBe("23514");
    await comment(qm, { ministry: youth, section: 0, body: "x".repeat(4000) });
    await comment(qm, { ministry: youth, section: 10 });
  });

  it("a comment's snapshot must belong to the same ministry (23514)", async () => {
    const { youth, lead, member, pastor } = await setup();
    const worship = await ministry("Worship");
    const wlead = await person("wlead@kclc.test");
    await join(worship, wlead, "lead");
    const [{ r: other }] = await (await asUser(db, wlead))<{ r: string }>(
      "select portal.submit_plan($1, 0, '{}'::jsonb) as r",
      [worship],
    );
    const [{ r: own }] = await (await asUser(db, lead))<{ r: string }>(
      "select portal.submit_plan($1, 0, '{}'::jsonb) as r",
      [youth],
    );
    const qp = await asUser(db, pastor);
    const error = await caught(comment(qp, { ministry: youth, snapshot: other }));
    expect(error.code).toBe("23514");
    expect(error.message).toBe("snapshot belongs to another plan");
    await comment(qp, { ministry: youth, snapshot: own });
    await comment(await asUser(db, member), { ministry: youth, snapshot: own });
  });
});

describe("replies", () => {
  it('a reply to a reply is refused (23514, message "replies go one level deep")', async () => {
    const { youth, member, pastor } = await setup();
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    const reply = await comment(await asUser(db, member), { ministry: youth, parent: root });
    const error = await caught(comment(await asUser(db, pastor), { ministry: youth, parent: reply }));
    expect(error.code).toBe("23514");
    expect(error.message).toBe("replies go one level deep");
  });

  it("a reply's ministry and section must match its parent (23514)", async () => {
    const { youth, member, pastor } = await setup();
    const worship = await ministry("Worship");
    const root = await comment(await asUser(db, pastor), { ministry: youth, section: 2 });
    const other = await comment(await asUser(db, pastor), { ministry: worship, section: 2 });
    const qm = await asUser(db, member);

    let error = await caught(comment(qm, { ministry: youth, section: 5, parent: root }));
    expect(error.code).toBe("23514");
    expect(error.message).toBe("a reply must match its comment's plan and section");

    // Same message whether or not the caller can see the parent.
    error = await caught(comment(qm, { ministry: youth, section: 2, parent: other }));
    expect(error.code).toBe("23514");
    expect(error.message).toBe("a reply must match its comment's plan and section");

    error = await caught(comment(await asUser(db, pastor), { ministry: worship, section: 2, parent: root }));
    expect(error.code).toBe("23514");
  });
});

describe("offline notes", () => {
  it("only reviewers write offline notes, and an offline note needs discussed_on (23514)", async () => {
    const { youth, lead, member, pastor } = await setup();
    const qp = await asUser(db, pastor);
    const note = await comment(qp, { ministry: youth, section: 4, kind: "offline_note", discussedOn: "2026-12-10" });

    for (const id of [lead, member]) {
      const error = await caught(
        comment(await asUser(db, id), { ministry: youth, kind: "offline_note", discussedOn: "2026-12-10" }),
      );
      expect(error.code).toBe("42501");
      expect(error.message).toBe("only reviewers write offline notes");
    }
    // Members still read the note.
    expect(await (await asUser(db, member))("select id from public.plan_comments")).toEqual([{ id: note }]);

    let error = await caught(comment(qp, { ministry: youth, kind: "offline_note" }));
    expect(error.code).toBe("23514");
    error = await caught(comment(qp, { ministry: youth, kind: "comment", discussedOn: "2026-12-10" }));
    expect(error.code).toBe("23514");
  });
});

describe("ministries that don't write a plan", () => {
  it("comments, replies and offline notes are refused (55000); outsiders still get 42501", async () => {
    const { youth, member, pastor, outsider } = await setup();
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    await db.query("update public.ministries set writes_plan = false where id = $1", [youth]);
    for (const [id, extra] of [
      [pastor, {}],
      [member, { parent: root }],
      [pastor, { kind: "offline_note", discussedOn: "2026-12-10" }],
    ] as const) {
      const error = await caught(comment(await asUser(db, id), { ministry: youth, ...extra }));
      expect(error.code).toBe("55000");
      expect(error.message).toBe("ministry does not write a plan");
    }
    const error = await caught(comment(await asUser(db, outsider), { ministry: youth }));
    expect(error.code).toBe("42501");
  });

  it("a ministry with no plan row takes no comments (55000)", async () => {
    const { youth, pastor } = await setup();
    await db.query("delete from public.ministry_plans where ministry_id = $1", [youth]);
    const error = await caught(comment(await asUser(db, pastor), { ministry: youth }));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("ministry does not write a plan");
  });
});

describe("Final plans", () => {
  it('no comments on a Final plan (55000 "plan is final")', async () => {
    const { youth, lead, member, pastor } = await setup();
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    const [{ r: snap }] = await (await asUser(db, lead))<{ r: string }>(
      "select portal.submit_plan($1, 0, '{}'::jsonb) as r",
      [youth],
    );
    await (await asUser(db, pastor))("select portal.finalize_plan($1, $2)", [youth, snap]);

    for (const [id, extra] of [
      [pastor, {}],
      [member, { parent: root }],
      [pastor, { kind: "offline_note", discussedOn: "2026-12-10" }],
    ] as const) {
      const error = await caught(comment(await asUser(db, id), { ministry: youth, ...extra }));
      expect(error.code).toBe("55000");
      expect(error.message).toBe("plan is final");
    }

    const error = await caught((await asUser(db, lead))(RESOLVE, [root, true]));
    expect(error.code).toBe("55000");
    expect(error.message).toBe("plan is final");
    expect((await row(root)).resolved_at).toBeNull();
  });
});

describe("resolving", () => {
  it("the ministry's lead or the comment's author resolves and unresolves; anyone else gets 42501", async () => {
    const { youth, lead, member, pastor, outsider } = await setup();
    const leader = await person("leader@kclc.test", { role: "leadership" });
    const root = await comment(await asUser(db, pastor), { ministry: youth });

    for (const id of [member, leader, outsider]) {
      const error = await caught((await asUser(db, id))(RESOLVE, [root, true]));
      expect(error.code).toBe("42501");
      expect(error.message).toBe("you cannot change this comment");
    }
    expect((await row(root)).resolved_at).toBeNull();

    await (await asUser(db, lead))(RESOLVE, [root, true]);
    let r = await row(root);
    expect(r.resolved_at).not.toBeNull();
    expect(r.resolved_by).toBe(lead);

    await (await asUser(db, pastor))(RESOLVE, [root, false]);
    r = await row(root);
    expect(r.resolved_at).toBeNull();
    expect(r.resolved_by).toBeNull();

    await (await asUser(db, pastor))(RESOLVE, [root, true]);
    expect((await row(root)).resolved_by).toBe(pastor);
  });

  it("an author who has lost access to the plan can't resolve their comment", async () => {
    const { youth, member } = await setup();
    const own = await comment(await asUser(db, member), { ministry: youth });
    await db.query("delete from public.ministry_members where profile_id = $1", [member]);
    expect((await caught((await asUser(db, member))(RESOLVE, [own, true]))).code).toBe("42501");
  });

  it("resolving re-checks two-factor", async () => {
    const { youth, pastor } = await setup();
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    await db.query("update public.profiles set mfa_required_from = '2020-01-01' where id = $1", [pastor]);
    expect((await caught((await asUser(db, pastor))(RESOLVE, [root, true]))).code).toBe("42501");
    await (await asUser(db, pastor, { aal: "aal2" }))(RESOLVE, [root, true]);
    expect((await row(root)).resolved_by).toBe(pastor);
  });

  it("a missing comment is 42501 and a null flag is 22023", async () => {
    const { youth, lead, pastor } = await setup();
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    const ql = await asUser(db, lead);
    expect((await caught(ql(RESOLVE, ["00000000-0000-0000-0000-000000000000", true]))).code).toBe("42501");
    expect((await caught(ql(RESOLVE, [root, null]))).code).toBe("22023");
    expect((await caught((await asAnon(db))(RESOLVE, [root, true]))).code).toBe("42501");
  });
});

describe("integrity", () => {
  it("author_id cannot be set to someone else (42501)", async () => {
    const { youth, member, pastor } = await setup();
    const error = await caught((await asUser(db, member))(INSERT_AS, [youth, 1, "Hi", null, "comment", pastor]));
    expect(error.code).toBe("42501");
    await (await asUser(db, member))(INSERT_AS, [youth, 1, "Hi", null, "comment", member]);
  });

  it("an insert can't pre-resolve a comment or pick its timestamp", async () => {
    const { youth, member } = await setup();
    const qm = await asUser(db, member);
    let error = await caught(
      qm("insert into public.plan_comments (ministry_id, section, body, resolved_at) values ($1, 1, 'x', now())", [youth]),
    );
    expect(error.code).toBe("42501");
    error = await caught(
      qm("insert into public.plan_comments (ministry_id, section, body, created_at) values ($1, 1, 'x', '2020-01-01')", [youth]),
    );
    expect(error.code).toBe("42501");
  });

  it("comments are never updated or deleted through the API", async () => {
    const { youth, lead, member, pastor } = await setup();
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    for (const id of [pastor, lead, member]) {
      const q = await asUser(db, id);
      expect((await caught(q("update public.plan_comments set body = 'changed' where id = $1", [root]))).code).toBe("42501");
      expect(
        (await caught(q("update public.plan_comments set resolved_at = now() where id = $1", [root]))).code,
      ).toBe("42501");
      expect((await caught(q("delete from public.plan_comments where id = $1", [root]))).code).toBe("42501");
    }
    const { rows } = await db.query<{ privilege_type: string }>(
      `select privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'plan_comments' and grantee = 'authenticated'
        order by privilege_type`,
    );
    expect(rows.map((r) => r.privilege_type)).toEqual(["SELECT"]);
    expect(await db.query("select body from public.plan_comments")).toMatchObject({ rows: [{ body: "A thought" }] });
  });

  it("the service role still writes and the guard still holds for it", async () => {
    const { youth, pastor } = await setup();
    const service = await asService(db);
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    const reply = (await service<{ id: string }>(INSERT_AS, [youth, 1, "x", root, "comment", pastor]))[0].id;
    const error = await caught(service(INSERT_AS, [youth, 1, "x", reply, "comment", pastor]));
    expect(error.code).toBe("23514");
  });

  it("deleting a profile that authored and resolved comments succeeds; the comments survive", async () => {
    const { youth, lead, member, pastor } = await setup();
    const root = await comment(await asUser(db, pastor), { ministry: youth });
    await (await asUser(db, pastor))(RESOLVE, [root, true]);
    const mine = await comment(await asUser(db, lead), { ministry: youth });
    await (await asService(db))("delete from public.profiles where id = $1", [pastor]);
    expect(await row(root)).toEqual({ id: root, author_id: null, resolved_at: expect.any(String), resolved_by: null });
    expect((await row(mine)).author_id).toBe(lead);
    // An authorless comment is still resolvable by the lead, and nobody else gains access.
    expect((await caught((await asUser(db, member))(RESOLVE, [root, false]))).code).toBe("42501");
    await (await asUser(db, lead))(RESOLVE, [root, false]);
    expect((await row(root)).resolved_at).toBeNull();
  });

  it("deleting a comment removes its replies; deleting a snapshot keeps the comment", async () => {
    const { youth, lead, member, pastor } = await setup();
    const [{ r: snap }] = await (await asUser(db, lead))<{ r: string }>(
      "select portal.submit_plan($1, 0, '{}'::jsonb) as r",
      [youth],
    );
    const root = await comment(await asUser(db, pastor), { ministry: youth, snapshot: snap });
    await comment(await asUser(db, member), { ministry: youth, parent: root });
    const keep = await comment(await asUser(db, pastor), { ministry: youth, snapshot: snap });
    await db.query("delete from public.plan_comments where id = $1", [root]);
    await db.query("delete from public.plan_snapshots where id = $1", [snap]);
    const { rows } = await db.query<{ id: string; snapshot_id: string | null }>(
      "select id, snapshot_id from public.plan_comments",
    );
    expect(rows).toEqual([{ id: keep, snapshot_id: null }]);
  });
});
