import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

// Migration 20261222000400: portal.prune_stale_records(), the 24-month
// retention job (Corex default: 24 months after last activity), run daily by
// pg_cron as 'portal-prune-stale-records'.

const PRUNE = "select portal.prune_stale_records() as r";
const OLD = "25 months";
const RECENT = "23 months";

type Report = {
  profiles_deleted: number;
  auth_users_deleted: number;
  auth_users_without_profile: number;
  forum_threads_deleted: number;
  word_drafts_deleted: number;
  events_deleted: number;
  plan_comments_deleted: number;
  plan_snapshots_deleted: number;
  audit_log_deleted: number;
};

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function scalar<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ v: T }>(sql, params);
  return rows[0]?.v as T;
}

async function exists(table: string, id: string): Promise<boolean> {
  return scalar<boolean>(`select exists (select 1 from ${table} where id = $1) as v`, [id]);
}

async function prune(): Promise<Report> {
  const rows = await (await asService(db))<{ r: Report }>(PRUNE);
  return rows[0].r;
}

type Status = "pending" | "approved" | "declined" | "suspended";

/** A person whose status last changed `changedAgo` ago and who last signed in `signedInAgo` ago (or never). */
async function person(
  email: string,
  opts: { status?: Status; role?: "admin" | "staff"; changedAgo?: string; signedInAgo?: string } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data, last_sign_in_at) values ($1, '{}', now() - $2::interval) returning id",
    [email, opts.signedInAgo ?? null],
  );
  const id = rows[0].id;
  const role = opts.role ?? "staff";
  await db.query(
    "update public.profiles set status = 'approved', church_role = $2::church_role, mfa_required_from = $3::date where id = $1",
    [id, role, role === "admin" ? "2999-01-01" : null],
  );
  if (opts.status && opts.status !== "approved") {
    await db.query("update public.profiles set status = $2::account_status where id = $1", [id, opts.status]);
  }
  if (opts.changedAgo) {
    await db.query("update public.profiles set status_changed_at = now() - $2::interval where id = $1", [id, opts.changedAgo]);
  }
  return id;
}

async function thread(author: string | null, activityAgo: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.forum_threads (category, title, body, author_id, created_at, last_activity_at)
     values ('general', 'T', 'B', $1, now() - $2::interval, now() - $2::interval) returning id`,
    [author, activityAgo],
  );
  return rows[0].id;
}

async function reply(threadId: string, author: string | null, ago: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_replies (thread_id, author_id, body, created_at) values ($1, $2, 'R', now() - $3::interval) returning id",
    [threadId, author, ago],
  );
  // Inserting a reply touches the thread; put its activity back where the test wants it.
  await db.query("update public.forum_threads set last_activity_at = now() - $2::interval where id = $1", [threadId, ago]);
  return rows[0].id;
}

describe("permissions", () => {
  it("anon and authenticated (even an admin at aal2) can't run it; the service role can", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    await expect((await asAnon(db))(PRUNE)).rejects.toThrow(/permission denied/);
    await expect((await asUser(db, admin, { aal: "aal2" }))(PRUNE)).rejects.toThrow(/permission denied/);
    await expect(prune()).resolves.toBeTruthy();
  });

  it("status_changed_at can't be set through the API, even on your own row", async () => {
    const staff = await person("s@kclc.test", { changedAgo: "1 day" });
    const before = await scalar<string>("select status_changed_at::text as v from public.profiles where id = $1", [staff]);
    await (await asUser(db, staff))(
      "update public.profiles set status_changed_at = now() - interval '10 years' where id = $1",
      [staff],
    );
    expect(await scalar<string>("select status_changed_at::text as v from public.profiles where id = $1", [staff])).toBe(before);
  });

  it("stamps status_changed_at when the status changes", async () => {
    const staff = await person("s@kclc.test", { changedAgo: OLD });
    await db.query("update public.profiles set status = 'suspended' where id = $1", [staff]);
    expect(
      await scalar<boolean>("select status_changed_at > now() - interval '1 minute' as v from public.profiles where id = $1", [staff]),
    ).toBe(true);
  });
});

describe("profiles", () => {
  it("deletes people suspended or declined more than 24 months ago, with their auth user", async () => {
    const suspended = await person("old-s@kclc.test", { status: "suspended", changedAgo: OLD, signedInAgo: "30 months" });
    const declined = await person("old-d@kclc.test", { status: "declined", changedAgo: OLD });
    const report = await prune();
    expect(await exists("public.profiles", suspended)).toBe(false);
    expect(await exists("public.profiles", declined)).toBe(false);
    expect(await exists("auth.users", suspended)).toBe(false);
    expect(report).toMatchObject({ profiles_deleted: 2, auth_users_deleted: 2, auth_users_without_profile: 0 });
  });

  it("keeps someone suspended recently, or who signed in within 24 months", async () => {
    const recent = await person("r@kclc.test", { status: "suspended", changedAgo: RECENT });
    const signedIn = await person("si@kclc.test", { status: "suspended", changedAgo: OLD, signedInAgo: "1 month" });
    await prune();
    expect(await exists("public.profiles", recent)).toBe(true);
    expect(await exists("public.profiles", signedIn)).toBe(true);
  });

  it("never deletes active staff or pending applicants, however old", async () => {
    const staff = await person("s@kclc.test", { changedAgo: "10 years", signedInAgo: "10 years" });
    const admin = await person("a@kclc.test", { role: "admin", changedAgo: "10 years" });
    const pending = await person("p@kclc.test", { status: "pending", changedAgo: "10 years" });
    await prune();
    for (const id of [staff, admin, pending]) expect(await exists("public.profiles", id)).toBe(true);
  });

  it("keeps other people's content; the deleted person's own recent posts stay with no author", async () => {
    const gone = await person("g@kclc.test", { status: "suspended", changedAgo: OLD });
    const other = await person("o@kclc.test");
    const theirs = await thread(gone, "1 day");
    const mine = await thread(other, "1 day");
    const replyToMine = await reply(mine, gone, "1 day");
    await prune();
    expect(await exists("public.forum_threads", theirs)).toBe(true);
    expect(await scalar<string | null>("select author_id as v from public.forum_threads where id = $1", [theirs])).toBeNull();
    expect(await scalar<string>("select author_id as v from public.forum_threads where id = $1", [mine])).toBe(other);
    expect(await exists("public.forum_replies", replyToMine)).toBe(true);
    expect(await exists("public.profiles", other)).toBe(true);
  });

  it("deletes the portal profile and reports the auth user when the auth row can't be deleted from SQL", async () => {
    await db.exec(`
      create function public.refuse_auth_delete() returns trigger language plpgsql as $$
      begin raise exception 'permission denied for table users' using errcode = '42501'; end $$;
      create trigger refuse_auth_delete before delete on auth.users for each row execute function public.refuse_auth_delete();
    `);
    const gone = await person("g@kclc.test", { status: "suspended", changedAgo: OLD });
    const report = await prune();
    expect(await exists("public.profiles", gone)).toBe(false);
    expect(await exists("auth.users", gone)).toBe(true);
    expect(report).toMatchObject({ profiles_deleted: 1, auth_users_deleted: 0, auth_users_without_profile: 1 });
  });
});

describe("content", () => {
  it("deletes forum threads with no activity for 24 months, with their replies and attachments", async () => {
    const author = await person("s@kclc.test");
    const stale = await thread(author, OLD);
    const staleReply = await reply(stale, author, OLD);
    await db.query(
      "insert into public.forum_attachments (thread_id, storage_path, name, size_bytes, mime, uploaded_by) values ($1, $2, 'a.pdf', 1, 'application/pdf', $3)",
      [stale, `forum/${stale}/a.pdf`, author],
    );
    const live = await thread(author, OLD);
    await reply(live, author, "1 day");
    const report = await prune();
    expect(await exists("public.forum_threads", stale)).toBe(false);
    expect(await exists("public.forum_replies", staleReply)).toBe(false);
    expect(await scalar<number>("select count(*)::int as v from public.forum_attachments where thread_id = $1", [stale])).toBe(0);
    expect(await exists("public.forum_threads", live)).toBe(true);
    expect(report.forum_threads_deleted).toBe(1);
  });

  it("keeps pinned forum threads however quiet", async () => {
    const author = await person("s@kclc.test");
    const pinned = await thread(author, OLD);
    await db.query("update public.forum_threads set pinned = true where id = $1", [pinned]);
    const report = await prune();
    expect(await exists("public.forum_threads", pinned)).toBe(true);
    expect(report.forum_threads_deleted).toBe(0);
  });

  it("the Word draft freeze can't be lifted by an API role setting the prune flag", async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.word_drafts (service_date, title, body, status, created_at, updated_at)
       values ('2024-01-07', 'W', 'B', 'posted', now() - $1::interval, now() - $1::interval) returning id`,
      [OLD],
    );
    // Even with a delete grant, the service role (or any API role) setting the flag is refused.
    await db.query("grant delete on public.word_drafts to service_role");
    await expect(
      db.transaction(async (tx) => {
        await tx.query("set local role service_role");
        await tx.query("select set_config('portal.retention_prune', 'on', true)");
        await tx.query("delete from public.word_drafts where id = $1", [rows[0].id]);
      }),
    ).rejects.toThrow(/already decided/);
    expect(await exists("public.word_drafts", rows[0].id)).toBe(true);
  });

  it("deletes word drafts untouched for 24 months, decided or not, and keeps recent ones", async () => {
    const insert = (date: string, status: string, ago: string) =>
      db.query<{ id: string }>(
        `insert into public.word_drafts (service_date, title, body, status, created_at, updated_at)
         values ($1, 'W', 'B', $2, now() - $3::interval, now() - $3::interval) returning id`,
        [date, status, ago],
      );
    const oldPosted = (await insert("2024-01-07", "posted", OLD)).rows[0].id;
    const oldDraft = (await insert("2024-01-14", "draft", OLD)).rows[0].id;
    const recent = (await insert("2026-01-04", "posted", RECENT)).rows[0].id;
    const report = await prune();
    expect(await exists("public.word_drafts", oldPosted)).toBe(false);
    expect(await exists("public.word_drafts", oldDraft)).toBe(false);
    expect(await exists("public.word_drafts", recent)).toBe(true);
    expect(report.word_drafts_deleted).toBe(2);
    // The freeze still holds outside the job.
    await expect(db.query("delete from public.word_drafts where id = $1", [recent])).rejects.toThrow(/already decided/);
  });

  it("deletes events that ended and were last updated over 24 months ago; keeps open-ended repeats", async () => {
    const owner = await person("s@kclc.test");
    const insert = async (startsAgo: string, recurrence: "none" | "weekly", until: string | null) => {
      const { rows } = await db.query<{ id: string }>(
        `insert into public.events (title, starts_at, ends_at, owner_id, created_by, recurrence, recurrence_until, status)
         values ('E', now() - $1::interval, now() - $1::interval + interval '1 hour', $2, $2, $3::event_recurrence, $4::date, 'confirmed')
         returning id`,
        [startsAgo, owner, recurrence, until],
      );
      await db.transaction(async (tx) => {
        await tx.query("set local session_replication_role = replica");
        await tx.query("update public.events set created_at = now() - $2::interval, updated_at = now() - $2::interval where id = $1", [rows[0].id, startsAgo]);
      });
      return rows[0].id;
    };
    const oldOnce = await insert(OLD, "none", null);
    const oldForever = await insert(OLD, "weekly", null);
    const oldEnded = await insert("30 months", "weekly", "2024-06-01");
    const recentOnce = await insert(RECENT, "none", null);
    const report = await prune();
    expect(await exists("public.events", oldOnce)).toBe(false);
    expect(await exists("public.events", oldEnded)).toBe(false);
    expect(await exists("public.events", oldForever)).toBe(true);
    expect(await exists("public.events", recentOnce)).toBe(true);
    expect(report.events_deleted).toBe(2);
  });

  it("deletes plan comment threads quiet for 24 months and older snapshots, keeping each plan's newest snapshot", async () => {
    const author = await person("s@kclc.test");
    const { rows } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ('youth', 'Youth') returning id");
    const ministry = rows[0].id;
    const comment = async (ago: string, parent: string | null = null) =>
      (
        await db.query<{ id: string }>(
          "insert into public.plan_comments (ministry_id, section, parent_id, body, author_id, created_at) values ($1, 1, $2, 'C', $3, now() - $4::interval) returning id",
          [ministry, parent, author, ago],
        )
      ).rows[0].id;
    const staleRoot = await comment(OLD);
    const staleReply = await comment(OLD, staleRoot);
    const liveRoot = await comment(OLD);
    const liveReply = await comment("1 day", liveRoot);
    const snapshot = async (n: number, ago: string) =>
      (
        await db.query<{ id: string }>(
          "insert into public.plan_snapshots (ministry_id, number, round, content, content_version, submitted_by, submitted_at) values ($1, $2, 'initial', '{}', 1, $3, now() - $4::interval) returning id",
          [ministry, n, author, ago],
        )
      ).rows[0].id;
    const first = await snapshot(1, "30 months");
    const newest = await snapshot(2, OLD);
    const report = await prune();
    expect(await exists("public.plan_comments", staleRoot)).toBe(false);
    expect(await exists("public.plan_comments", staleReply)).toBe(false);
    expect(await exists("public.plan_comments", liveRoot)).toBe(true);
    expect(await exists("public.plan_comments", liveReply)).toBe(true);
    expect(await exists("public.plan_snapshots", first)).toBe(false);
    expect(await exists("public.plan_snapshots", newest)).toBe(true);
    expect(report).toMatchObject({ plan_comments_deleted: 2, plan_snapshots_deleted: 1 });
  });

  it("deletes audit rows older than 24 months, keeps recent ones and records its own run", async () => {
    await db.query(
      "insert into public.audit_log (action, target_type, created_at) values ('x.old', 'test', now() - interval '25 months'), ('x.new', 'test', now() - interval '23 months')",
    );
    const report = await prune();
    expect(report.audit_log_deleted).toBe(1);
    const actions = await db.query<{ action: string }>("select action from public.audit_log where target_type in ('test', 'retention') order by id");
    expect(actions.rows.map((r) => r.action)).toEqual(["x.new", "retention.prune"]);
  });
});
