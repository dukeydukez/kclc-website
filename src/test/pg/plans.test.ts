import { afterEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applyMigrationsFrom, asService, asUser, createTestDb, type Query } from "./db";

// Phase 2 Task 4 (migration 20261215000200): the 2027 ministry plan tracker.
// One row per ministry; the guard stamps who changed it and refuses files from
// outside the ministry's folders. Who reads and changes a plan moved to
// migration 20261220000100 (plan-documents.test.ts).

type ChurchRole = "admin" | "leadership" | "staff" | "member";
type Status = "pending" | "approved" | "declined" | "suspended";

const PLANS = "20261215000200";
const FAR = "2999-01-01";
const FOLDER_MESSAGE = "plan file must be in this ministry’s folder";
// The tests that build the database in two steps get more than vitest's 5 s default.
const BUILD_TIMEOUT = 20_000;

let db: PGlite;

afterEach(async () => {
  await db.close();
});

async function fresh(): Promise<void> {
  db = await createTestDb();
}

async function person(
  email: string,
  opts: { status?: Status; role?: ChurchRole } = {},
): Promise<string> {
  const role = opts.role ?? "staff";
  const privileged = role === "admin" || role === "leadership";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, opts.status ?? "approved", role, privileged ? FAR : null],
  );
  return rows[0].id;
}

async function ministry(slug: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $1) returning id",
    [slug],
  );
  return rows[0].id;
}

async function member(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3::ministry_role)",
    [ministryId, profileId, role],
  );
}

async function folder(ministryId: string | null, visibility: "all" | "leadership" | "ministry"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.folders (name, ministry_id, visibility) values ($1, $2, $3::folder_visibility) returning id",
    [`Folder ${Math.random().toString(36).slice(2)}`, ministryId, visibility],
  );
  return rows[0].id;
}

async function file(folderId: string, name = "plan.pdf"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.files (folder_id, storage_path, name, size_bytes, mime) values ($1, $2, $3, 10, 'application/pdf') returning id",
    [folderId, `${folderId}/${name}`, name],
  );
  return rows[0].id;
}

type PlanRow = {
  ministry_id: string;
  status: string;
  file_id: string | null;
  updated_by: string | null;
  updated_at: string | null;
};

async function planRow(ministryId: string): Promise<PlanRow> {
  const { rows } = await db.query<PlanRow>(
    "select ministry_id, status::text as status, file_id, updated_by, updated_at::text as updated_at from public.ministry_plans where ministry_id = $1",
    [ministryId],
  );
  return rows[0];
}

const SET_STATUS =
  "update public.ministry_plans set status = $2::plan_status where ministry_id = $1 returning ministry_id, status::text as status";
const SET_FILE = "update public.ministry_plans set file_id = $2 where ministry_id = $1 returning ministry_id";

async function caught(promise: Promise<unknown>): Promise<{ code?: string; message?: string }> {
  try {
    await promise;
  } catch (error) {
    return error as { code?: string; message?: string };
  }
  return {};
}

async function visible(q: Query): Promise<number> {
  const rows = await q<{ n: number }>("select count(*)::int as n from public.ministry_plans");
  return rows[0].n;
}

describe("one plan row per ministry", () => {
  it(
    "a new ministry gets a Not started row; existing ministries are backfilled",
    async () => {
      db = await createTestDb({ before: PLANS });
      const existing = await ministry("youth");
      await applyMigrationsFrom(db, PLANS);

      expect(await planRow(existing)).toMatchObject({
        status: "not_started",
        file_id: null,
        updated_by: null,
        updated_at: null,
      });

      const added = await ministry("worship");
      expect(await planRow(added)).toMatchObject({ status: "not_started", updated_at: null });
    },
    BUILD_TIMEOUT,
  );
});

// Migration 20261220000100 took away every direct update by `authenticated`:
// plans change only through the plan RPCs (see plan-documents.test.ts). The
// cases that had a lead, leadership or an admin update this table directly
// were removed with it; what's left checks the guard through the service role.

describe("suspended access", () => {
  it("a suspended person at aal2 reads no plan rows, and every write is refused", async () => {
    await fresh();
    const m1 = await ministry("worship");
    const lead = await person("l@kclc.test", { status: "suspended" });
    const leader = await person("x@kclc.test", { status: "suspended", role: "leadership" });
    await member(m1, lead, "lead");
    const f = await file(await folder(m1, "ministry"));

    for (const id of [lead, leader]) {
      const q = await asUser(db, id, { aal: "aal2" });
      expect(await visible(q)).toBe(0);
      expect((await caught(q(SET_STATUS, [m1, "final"]))).code).toBe("42501");
      expect((await caught(q(SET_FILE, [m1, f]))).code).toBe("42501");
    }
    expect(await planRow(m1)).toMatchObject({ status: "not_started", file_id: null, updated_by: null });
  });
});

describe("leadership", () => {
  it("leadership reads every row but can't update one directly", async () => {
    await fresh();
    const youth = await ministry("youth");
    await ministry("worship");
    const leader = await person("leader@kclc.test", { role: "leadership" });
    const q = await asUser(db, leader);

    expect(await visible(q)).toBe(2);
    expect((await caught(q(SET_STATUS, [youth, "final"]))).code).toBe("42501");
    expect((await planRow(youth)).status).toBe("not_started");
  });
});

describe("plan files", () => {
  it("a file from the ministry’s own folder is accepted and audited", async () => {
    await fresh();
    const youth = await ministry("youth");
    const own = await file(await folder(youth, "ministry"));

    expect(await (await asService(db))(SET_FILE, [youth, own])).toEqual([{ ministry_id: youth }]);
    const row = await planRow(youth);
    expect(row.file_id).toBe(own);
    expect(row.updated_at).not.toBeNull();

    const { rows } = await db.query<{ action: string; detail: unknown }>(
      "select action, detail from public.audit_log where action like 'plan.%'",
    );
    expect(rows).toEqual([{ action: "plan.file", detail: { from: null, to: own } }]);
  });

  it("file from another ministry’s folder or a church-wide folder is refused, even for the service role", async () => {
    await fresh();
    const youth = await ministry("youth");
    const worship = await ministry("worship");

    const otherMinistry = await file(await folder(worship, "ministry"));
    const churchWide = await file(await folder(null, "all"), "church.pdf");
    const leadershipOnly = await file(await folder(null, "leadership"), "board.pdf");

    const q = await asService(db);
    for (const fileId of [otherMinistry, churchWide, leadershipOnly]) {
      const error = await caught(q(SET_FILE, [youth, fileId]));
      expect(error.code).toBe("23514");
      expect(error.message).toBe(FOLDER_MESSAGE);
    }
    expect((await planRow(youth)).file_id).toBeNull();
  });

  it("deleting the linked file clears file_id", async () => {
    await fresh();
    const youth = await ministry("youth");
    const own = await file(await folder(youth, "ministry"));
    await db.query("update public.ministry_plans set file_id = $2 where ministry_id = $1", [youth, own]);
    await db.query("delete from public.files where id = $1", [own]);
    expect((await planRow(youth)).file_id).toBeNull();
  });
});

describe("no direct writes", () => {
  it("authenticated has no insert, update or delete", async () => {
    await fresh();
    const youth = await ministry("youth");
    const worship = await ministry("worship");
    const leader = await person("leader@kclc.test", { role: "admin" });
    const q = await asUser(db, leader);
    expect((await caught(q("update public.ministry_plans set ministry_id = $2 where ministry_id = $1", [youth, worship]))).code).toBe("42501");
    expect((await caught(q("delete from public.ministry_plans where ministry_id = $1", [youth]))).code).toBe("42501");
    expect((await caught(q("insert into public.ministry_plans (ministry_id) values (gen_random_uuid())"))).code).toBe(
      "42501",
    );
  });
});
