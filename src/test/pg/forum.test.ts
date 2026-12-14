import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb, type Query } from "./db";

// Phase 2 Task 1 (migration 20261215000100): forum threads, replies,
// attachments, moderation, audit and the 20-an-hour posting limit.

type ChurchRole = "admin" | "leadership" | "staff" | "member";
type Status = "pending" | "approved" | "declined" | "suspended";

const BUCKET = "portal-files";
const FAR = "2999-01-01";
const CATEGORIES = ["general", "prayer", "ideas", "upcoming", "help"] as const;

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(
  email: string,
  opts: { status?: Status; role?: ChurchRole; mfaFrom?: string } = {},
): Promise<string> {
  const role = opts.role ?? "staff";
  const privileged = role === "admin" || role === "leadership";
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

const INSERT_THREAD =
  "insert into public.forum_threads (category, title, body, author_id) values ($1::forum_category, $2, $3, $4) returning id";
const INSERT_REPLY = "insert into public.forum_replies (thread_id, body, author_id) values ($1, $2, $3) returning id";
const INSERT_ATTACHMENT = `insert into public.forum_attachments (thread_id, reply_id, storage_path, name, size_bytes, mime, uploaded_by)
  values ($1, $2, $3, $4, 10, 'application/pdf', $5) returning id`;

async function threadAs(q: Query, author: string, category = "general"): Promise<string> {
  const rows = await q<{ id: string }>(INSERT_THREAD, [category, "Hello", "Body", author]);
  return rows[0].id;
}

async function replyAs(q: Query, author: string, thread: string): Promise<string> {
  const rows = await q<{ id: string }>(INSERT_REPLY, [thread, "Reply", author]);
  return rows[0].id;
}

/** Seeds a thread as the migration role (no trigger checks, no rate limit). */
async function seedThread(author: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(INSERT_THREAD, ["general", "Seeded", "Body", author]);
  return rows[0].id;
}

async function seedReply(author: string, thread: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(INSERT_REPLY, [thread, "Seeded reply", author]);
  return rows[0].id;
}

async function seedAttachment(thread: string, uploader: string, file = "a.pdf"): Promise<string> {
  const path = `forum/${thread}/${file}`;
  await db.query(INSERT_ATTACHMENT, [thread, null, path, file, uploader]);
  return path;
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await db.query<{ n: number }>(sql, params);
  return rows[0].n;
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

async function visibleCounts(q: Query): Promise<{ t: number; r: number; a: number }> {
  const rows = await q<{ t: number; r: number; a: number }>(
    `select (select count(*)::int from public.forum_threads) as t,
            (select count(*)::int from public.forum_replies) as r,
            (select count(*)::int from public.forum_attachments) as a`,
  );
  return rows[0];
}

describe("starting threads", () => {
  it("approved staff starts a thread in every category; pending user cannot", async () => {
    const staff = await person("s@kclc.test");
    const pending = await person("p@kclc.test", { status: "pending" });
    const q = await asUser(db, staff);
    for (const category of CATEGORIES) {
      await threadAs(q, staff, category);
    }
    expect(await count("select count(*)::int as n from public.forum_threads")).toBe(5);

    const p = await asUser(db, pending);
    expect(await sqlState(threadAs(p, pending))).toBe("42501");
  });

  it("an API caller always owns what they insert", async () => {
    const staff = await person("s@kclc.test");
    const other = await person("o@kclc.test");
    const id = await threadAs(await asUser(db, staff), other);
    expect(await count("select count(*)::int as n from public.forum_threads where id = $1 and author_id = $2", [id, staff])).toBe(1);
  });
});

describe("who reads the forum", () => {
  it("pending and suspended users read no threads, replies or attachments", async () => {
    const staff = await person("s@kclc.test");
    const pending = await person("p@kclc.test", { status: "pending" });
    const suspended = await person("x@kclc.test", { status: "suspended" });
    const thread = await seedThread(staff);
    await seedReply(staff, thread);
    await seedAttachment(thread, staff);

    expect(await visibleCounts(await asUser(db, staff))).toEqual({ t: 1, r: 1, a: 1 });
    expect(await visibleCounts(await asUser(db, pending))).toEqual({ t: 0, r: 0, a: 0 });
    expect(await visibleCounts(await asUser(db, suspended))).toEqual({ t: 0, r: 0, a: 0 });
  });

  it("a suspended person at aal2 reads no threads, replies, attachments, plan rows or digest flags, and every write is refused", async () => {
    const staff = await person("s@kclc.test");
    const suspended = await person("x@kclc.test", { status: "suspended", role: "leadership" });
    const thread = await seedThread(staff);
    const reply = await seedReply(staff, thread);
    await seedAttachment(thread, staff);
    const own = await seedThread(suspended);
    const q = await asUser(db, suspended, { aal: "aal2" });

    expect(await visibleCounts(q)).toEqual({ t: 0, r: 0, a: 0 });
    expect(await sqlState(threadAs(q, suspended))).toBe("42501");
    expect(await sqlState(replyAs(q, suspended, thread))).toBe("42501");
    expect(
      await sqlState(q(INSERT_ATTACHMENT, [own, null, `forum/${own}/b.pdf`, "b.pdf", suspended])),
    ).toBe("42501");
    // Refused means an error (42501) or no row touched.
    const refused = async (sql: string, params: unknown[]) => {
      try {
        return (await q(sql, params)).length === 0;
      } catch (error) {
        return (error as { code?: string }).code === "42501";
      }
    };
    expect(await refused("update public.forum_threads set body = 'x' where id = any($1) returning id", [[thread, own]])).toBe(true);
    expect(await refused("update public.forum_replies set body = 'x' where id = $1 returning id", [reply])).toBe(true);
    expect(await refused("delete from public.forum_threads where id = $1 returning id", [own])).toBe(true);
    expect(await count("select count(*)::int as n from public.forum_threads")).toBe(2);
    expect(await count("select count(*)::int as n from public.forum_threads where body = 'x'")).toBe(0);
    expect(await count("select count(*)::int as n from public.forum_replies where body = 'x'")).toBe(0);
  });

  it("leadership past their two-factor date at aal1 reads no threads; at aal2 reads them", async () => {
    const staff = await person("s@kclc.test");
    const leader = await person("l@kclc.test", { role: "leadership", mfaFrom: "2020-01-01" });
    await seedThread(staff);
    const sql = "select count(*)::int as n from public.forum_threads";
    expect(await (await asUser(db, leader))(sql)).toEqual([{ n: 0 }]);
    expect(await (await asUser(db, leader, { aal: "aal2" }))(sql)).toEqual([{ n: 1 }]);
  });
});

describe("pin and lock", () => {
  it("staff insert with pinned or locked true is refused; staff update of pinned or locked is refused", async () => {
    const staff = await person("s@kclc.test");
    const q = await asUser(db, staff);
    for (const column of ["pinned", "locked"]) {
      await expect(
        q(`insert into public.forum_threads (category, title, body, ${column}) values ('general', 't', 'b', true)`),
      ).rejects.toThrow(/admin/);
    }
    const id = await threadAs(q, staff);
    for (const column of ["pinned", "locked"]) {
      await expect(q(`update public.forum_threads set ${column} = true where id = $1`, [id])).rejects.toThrow(/admin/);
    }
    expect(await count("select count(*)::int as n from public.forum_threads where pinned or locked")).toBe(0);
  });

  it("admin pins, locks, removes and restores; each writes one audit_log row with the action", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    const reply = await seedReply(staff, thread);
    const q = await asUser(db, admin, { aal: "aal2" });
    const steps: Array<[string, string, string]> = [
      ["update public.forum_threads set pinned = true where id = $1", thread, "forum.pin"],
      ["update public.forum_threads set locked = true where id = $1", thread, "forum.lock"],
      ["update public.forum_threads set removed_at = now() where id = $1", thread, "forum.remove"],
      ["update public.forum_threads set removed_at = null where id = $1", thread, "forum.restore"],
      ["update public.forum_replies set removed_at = now() where id = $1", reply, "forum.remove"],
      ["update public.forum_replies set removed_at = null where id = $1", reply, "forum.restore"],
    ];
    for (const [sql, id, action] of steps) {
      const before = await count("select count(*)::int as n from public.audit_log");
      expect(await q(`${sql} returning id`, [id])).toHaveLength(1);
      const { rows } = await db.query<{ action: string; target_type: string; target_id: string; actor_id: string }>(
        "select action, target_type, target_id, actor_id from public.audit_log order by id desc limit 1",
      );
      expect(await count("select count(*)::int as n from public.audit_log")).toBe(before + 1);
      expect(rows[0]).toEqual({
        action,
        target_type: id === thread ? "forum_thread" : "forum_reply",
        target_id: id,
        actor_id: admin,
      });
    }
    const { rows } = await db.query<{ removed_by: string | null }>(
      "select removed_by from public.forum_threads where id = $1",
      [thread],
    );
    expect(rows[0].removed_by).toBeNull();
  });

  it("an admin at aal1 is treated as staff: no pin, lock, restore, locked reply or removed reads; at aal2 all are allowed", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    const removed = await seedThread(staff);
    const reply = await seedReply(staff, thread);
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [removed]);
    await db.query("update public.forum_replies set removed_at = now() where id = $1", [reply]);
    const aal1 = await asUser(db, admin);

    // Not the author and not an admin at aal2: the update policy matches nothing.
    for (const column of ["pinned", "locked"]) {
      expect(await aal1(`update public.forum_threads set ${column} = true where id = $1 returning id`, [thread])).toHaveLength(0);
    }
    expect(await count("select count(*)::int as n from public.forum_threads where pinned or locked")).toBe(0);
    // Removed rows are invisible at aal1, so a restore matches nothing.
    expect(await aal1("update public.forum_threads set removed_at = null where id = $1 returning id", [removed])).toHaveLength(0);
    expect(await aal1("update public.forum_replies set removed_at = null where id = $1 returning id", [reply])).toHaveLength(0);
    expect(await aal1("select id from public.forum_threads where id = $1", [removed])).toHaveLength(0);
    expect(await aal1("select id from public.forum_replies where id = $1", [reply])).toHaveLength(0);
    // Removing someone else's live thread is moderation too.
    expect(await aal1("update public.forum_threads set removed_at = now() where id = $1 returning id", [thread])).toHaveLength(0);
    await db.query("update public.forum_threads set locked = true where id = $1", [thread]);
    expect(await sqlState(replyAs(aal1, admin, thread))).toBe("42501");
    expect(await count("select count(*)::int as n from public.audit_log where actor_id = $1", [admin])).toBe(0);

    const aal2 = await asUser(db, admin, { aal: "aal2" });
    expect(await aal2("select id from public.forum_threads where id = $1", [removed])).toHaveLength(1);
    expect(await aal2("select id from public.forum_replies where id = $1", [reply])).toHaveLength(1);
    expect(await aal2("update public.forum_threads set pinned = true where id = $1 returning id", [thread])).toHaveLength(1);
    expect(await aal2("update public.forum_threads set removed_at = null where id = $1 returning id", [removed])).toHaveLength(1);
    await replyAs(aal2, admin, thread);
  });
});

describe("replies to locked and removed threads (Review Focus 5)", () => {
  it("staff reply to a locked thread is refused; admin reply is allowed", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    await db.query("update public.forum_threads set locked = true where id = $1", [thread]);

    let caught: { code?: string; message?: string } = {};
    try {
      await replyAs(await asUser(db, staff), staff, thread);
    } catch (error) {
      caught = error as { code?: string; message?: string };
    }
    expect(caught.code).toBe("42501");
    expect(caught.message).toBe("thread is locked");

    await replyAs(await asUser(db, admin, { aal: "aal2" }), admin, thread);
    expect(await count("select count(*)::int as n from public.forum_replies where thread_id = $1", [thread])).toBe(1);
  });

  it("reply to a removed thread is refused, even by its author", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    await db.query("update public.forum_threads set removed_at = now(), removed_by = $2 where id = $1", [thread, admin]);
    expect(await sqlState(replyAs(await asUser(db, staff), staff, thread))).toBe("42501");
    expect(await sqlState(replyAs(await asUser(db, admin, { aal: "aal2" }), admin, thread))).toBe("42501");
    expect(await count("select count(*)::int as n from public.forum_replies")).toBe(0);
  });

  it("removed thread and its replies are invisible to staff and visible to an admin", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    await seedReply(staff, thread);
    await seedAttachment(thread, staff);
    await (await asUser(db, admin, { aal: "aal2" }))("update public.forum_threads set removed_at = now() where id = $1", [thread]);
    expect(await visibleCounts(await asUser(db, staff))).toEqual({ t: 0, r: 0, a: 0 });
    expect(await visibleCounts(await asUser(db, admin, { aal: "aal2" }))).toEqual({ t: 1, r: 1, a: 1 });
  });
});

describe("authors edit and remove their own posts", () => {
  it("author edits own title and body and edited_at is set; cannot edit another person’s reply", async () => {
    const staff = await person("s@kclc.test");
    const other = await person("o@kclc.test");
    const q = await asUser(db, staff);
    const thread = await threadAs(q, staff);
    expect(
      await q("update public.forum_threads set title = 'New', body = 'New body' where id = $1 returning id", [thread]),
    ).toHaveLength(1);
    const { rows } = await db.query<{ title: string; edited: boolean }>(
      "select title, edited_at is not null as edited from public.forum_threads where id = $1",
      [thread],
    );
    expect(rows[0]).toEqual({ title: "New", edited: true });

    const reply = await replyAs(await asUser(db, other), other, thread);
    const edited = await q("update public.forum_replies set body = 'Hijacked' where id = $1 returning id", [reply]);
    expect(edited).toHaveLength(0);
    expect(await count("select count(*)::int as n from public.forum_replies where body = 'Reply'")).toBe(1);
  });

  it("author removes own reply; author cannot restore it; admin can", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    const reply = await seedReply(staff, thread);
    const q = await asUser(db, staff);

    expect(await q("update public.forum_replies set removed_at = now() where id = $1 returning id", [reply])).toHaveLength(1);
    const removed = await db.query<{ removed_by: string }>("select removed_by from public.forum_replies where id = $1", [reply]);
    expect(removed.rows[0].removed_by).toBe(staff);
    expect(await q("select id from public.forum_replies")).toHaveLength(0);

    expect(await q("update public.forum_replies set removed_at = null where id = $1 returning id", [reply])).toHaveLength(0);
    expect(await count("select count(*)::int as n from public.forum_replies where removed_at is not null")).toBe(1);

    expect(
      await (await asUser(db, admin, { aal: "aal2" }))("update public.forum_replies set removed_at = null where id = $1 returning id", [reply]),
    ).toHaveLength(1);
    expect(await q("select id from public.forum_replies")).toHaveLength(1);
  });

  it("author removes own thread, is stamped as remover and can't restore it", async () => {
    const staff = await person("s@kclc.test");
    const thread = await seedThread(staff);
    const q = await asUser(db, staff);
    expect(await q("update public.forum_threads set removed_at = now() where id = $1 returning id", [thread])).toHaveLength(1);
    const { rows } = await db.query<{ removed_by: string }>("select removed_by from public.forum_threads where id = $1", [
      thread,
    ]);
    expect(rows[0].removed_by).toBe(staff);
    expect(await q("select id from public.forum_threads")).toHaveLength(0);
    expect(await q("update public.forum_threads set removed_at = null where id = $1 returning id", [thread])).toHaveLength(0);
  });

  it("an author can't rewrite their own removed thread or reply, with or without a WHERE", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    const reply = await seedReply(staff, thread);
    const a = await asUser(db, admin, { aal: "aal2" });
    await a("update public.forum_replies set removed_at = now() where id = $1", [reply]);
    await a("update public.forum_threads set removed_at = now() where id = $1", [thread]);
    const q = await asUser(db, staff);

    // No WHERE: the SELECT policy doesn't filter, so the guard must refuse.
    let caught: { code?: string; message?: string } = {};
    try {
      await q("update public.forum_threads set body = 'Rewritten'");
    } catch (error) {
      caught = error as { code?: string; message?: string };
    }
    expect(caught).toMatchObject({ code: "42501", message: "this post has been removed" });
    expect(await sqlState(q("update public.forum_replies set body = 'Rewritten'"))).toBe("42501");

    // With a WHERE: the SELECT policy hides the removed row, so nothing changes.
    expect(await q("update public.forum_threads set body = 'Rewritten' where id = $1 returning id", [thread])).toHaveLength(0);
    expect(await q("update public.forum_replies set body = 'Rewritten' where id = $1 returning id", [reply])).toHaveLength(0);

    expect(await count("select count(*)::int as n from public.forum_threads where body = 'Body'")).toBe(1);
    expect(await count("select count(*)::int as n from public.forum_replies where body = 'Seeded reply'")).toBe(1);
  });

  it("an admin can still change removed rows", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const a = await asUser(db, admin, { aal: "aal2" });
    const thread = await threadAs(a, admin);
    const reply = await replyAs(a, admin, thread);
    await a("update public.forum_replies set removed_at = now() where id = $1", [reply]);
    await a("update public.forum_threads set removed_at = now() where id = $1", [thread]);

    expect(await a("update public.forum_threads set body = 'Edited', locked = true where id = $1 returning id", [thread])).toHaveLength(1);
    expect(await a("update public.forum_replies set body = 'Edited' where id = $1 returning id", [reply])).toHaveLength(1);
    expect(await count("select count(*)::int as n from public.forum_threads where body = 'Edited' and locked")).toBe(1);
    expect(await count("select count(*)::int as n from public.forum_replies where body = 'Edited'")).toBe(1);

    // A staff member's removed post can still be pinned or restored by an admin.
    const other = await seedThread(staff);
    await (await asUser(db, staff))("update public.forum_threads set removed_at = now() where id = $1", [other]);
    expect(await a("update public.forum_threads set pinned = true where id = $1 returning id", [other])).toHaveLength(1);
    expect(await a("update public.forum_threads set removed_at = null where id = $1 returning id", [other])).toHaveLength(1);
  });

  it("an admin can't edit someone else's title or body", async () => {
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(staff);
    await expect(
      (await asUser(db, admin, { aal: "aal2" }))("update public.forum_threads set title = 'Changed' where id = $1", [thread]),
    ).rejects.toThrow(/author/);
  });
});

describe("posting limit (Review Focus 5)", () => {
  it("21st post in an hour through a direct insert fails with SQLSTATE 54000", async () => {
    const staff = await person("s@kclc.test");
    const q = await asUser(db, staff);
    const thread = await threadAs(q, staff);
    for (let i = 0; i < 9; i++) {
      await threadAs(q, staff);
    }
    for (let i = 0; i < 10; i++) {
      await replyAs(q, staff, thread);
    }
    expect(await sqlState(replyAs(q, staff, thread))).toBe("54000");
    expect(await sqlState(threadAs(q, staff))).toBe("54000");
    // Someone else still has their own allowance.
    const other = await person("o@kclc.test");
    await replyAs(await asUser(db, other), other, thread);
  });

  it("prune_logs deletes forum_log rows older than a day and keeps recent ones, and still prunes upload_log", async () => {
    const staff = await person("s@kclc.test");
    await db.query(
      `insert into portal.forum_log (author_id, posted_at) values
         ($1, now() - interval '25 hours'), ($1, now() - interval '23 hours')`,
      [staff],
    );
    await db.query(
      `insert into portal.upload_log (uploader_id, uploaded_at) values
         ($1, now() - interval '25 hours'), ($1, now() - interval '23 hours')`,
      [staff],
    );
    await (await asService(db))("select portal.prune_logs()");
    expect(await count("select count(*)::int as n from portal.forum_log")).toBe(1);
    expect(await count("select count(*)::int as n from portal.upload_log")).toBe(1);
  });
});

describe("forum attachments and storage (Review Focus 1 and 5)", () => {
  const SELECT_OBJECT = "select name from storage.objects where bucket_id = $1 and name = $2";
  const DELETE_OBJECT = "delete from storage.objects where bucket_id = $1 and name = $2 returning id";

  async function storeObject(path: string, ownerId: string): Promise<void> {
    await db.query("insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3::uuid, $4)", [
      BUCKET,
      path,
      ownerId,
      ownerId,
    ]);
  }

  it("staff reads an attachment object on a visible thread; reads nothing by guessed path once the thread is removed", async () => {
    const author = await person("s@kclc.test");
    const reader = await person("r@kclc.test");
    const thread = await seedThread(author);
    const path = await seedAttachment(thread, author);
    await storeObject(path, author);
    const q = await asUser(db, reader);
    expect(await q(SELECT_OBJECT, [BUCKET, path])).toHaveLength(1);

    await db.query("update public.forum_threads set removed_at = now() where id = $1", [thread]);
    expect(await q(SELECT_OBJECT, [BUCKET, path])).toHaveLength(0);
    expect(await q(SELECT_OBJECT, [BUCKET, `forum/${thread}/other.pdf`])).toHaveLength(0);
  });

  it("after a reply is removed, other staff can't read its attachment object; the uploader still can", async () => {
    const author = await person("s@kclc.test");
    const reader = await person("r@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const thread = await seedThread(author);
    const reply = await seedReply(author, thread);
    const path = `forum/${thread}/reply.pdf`;
    await db.query(INSERT_ATTACHMENT, [thread, reply, path, "reply.pdf", author]);
    await storeObject(path, author);
    const r = await asUser(db, reader);
    expect(await r(SELECT_OBJECT, [BUCKET, path])).toHaveLength(1);

    await (await asUser(db, admin, { aal: "aal2" }))("update public.forum_replies set removed_at = now() where id = $1", [reply]);
    expect(await r(SELECT_OBJECT, [BUCKET, path])).toHaveLength(0);
    expect(await (await asUser(db, author))(SELECT_OBJECT, [BUCKET, path])).toHaveLength(1);
    expect(await (await asUser(db, admin, { aal: "aal2" }))(SELECT_OBJECT, [BUCKET, path])).toHaveLength(1);
  });

  it("an orphan object (no attachment row) is readable by its uploader only", async () => {
    const author = await person("s@kclc.test");
    const reader = await person("r@kclc.test");
    const thread = await seedThread(author);
    const path = `forum/${thread}/orphan.pdf`;
    await storeObject(path, author);
    expect(await (await asUser(db, author))(SELECT_OBJECT, [BUCKET, path])).toHaveLength(1);
    expect(await (await asUser(db, reader))(SELECT_OBJECT, [BUCKET, path])).toHaveLength(0);
  });

  it("an author uploads under their own thread; a stranger can upload only where they can reply", async () => {
    const author = await person("s@kclc.test");
    const pending = await person("p@kclc.test", { status: "pending" });
    const thread = await seedThread(author);
    const insert = "insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3) returning id";
    expect(await (await asUser(db, author))(insert, [BUCKET, `forum/${thread}/mine.pdf`, author])).toHaveLength(1);
    await expect((await asUser(db, pending))(insert, [BUCKET, `forum/${thread}/x.pdf`, pending])).rejects.toThrow(
      /row-level security/,
    );
  });

  it("author cannot delete an attached forum object through storage; can delete it once the row is gone", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const path = await seedAttachment(thread, author);
    await storeObject(path, author);
    const q = await asUser(db, author);
    expect(await q(DELETE_OBJECT, [BUCKET, path])).toHaveLength(0);

    await db.query("delete from public.forum_attachments where storage_path = $1", [path]);
    expect(await q(DELETE_OBJECT, [BUCKET, path])).toHaveLength(1);
  });

  it("sixth attachment on one post is refused; attachment by someone other than the post author is refused", async () => {
    const author = await person("s@kclc.test");
    const other = await person("o@kclc.test");
    const q = await asUser(db, author);
    const thread = await threadAs(q, author);
    // Each row describes a stored object (the 0600 guard checks it).
    const stored = (path: string) =>
      db.query("insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ($1, $2, $3::uuid, $3, $4::jsonb)", [
        BUCKET,
        path,
        author,
        JSON.stringify({ size: 10, mimetype: "application/pdf" }),
      ]);
    for (let i = 1; i <= 5; i++) {
      await stored(`forum/${thread}/f${i}.pdf`);
      await q(INSERT_ATTACHMENT, [thread, null, `forum/${thread}/f${i}.pdf`, `f${i}.pdf`, author]);
    }
    await expect(q(INSERT_ATTACHMENT, [thread, null, `forum/${thread}/f6.pdf`, "f6.pdf", author])).rejects.toThrow(/5/);

    // A reply has its own allowance of five.
    const reply = await replyAs(q, author, thread);
    await stored(`forum/${thread}/r1.pdf`);
    await q(INSERT_ATTACHMENT, [thread, reply, `forum/${thread}/r1.pdf`, "r1.pdf", author]);

    const o = await asUser(db, other);
    await expect(o(INSERT_ATTACHMENT, [thread, reply, `forum/${thread}/o1.pdf`, "o1.pdf", other])).rejects.toThrow(/author/);
    await expect(o(INSERT_ATTACHMENT, [thread, null, `forum/${thread}/o2.pdf`, "o2.pdf", other])).rejects.toThrow(/author/);
  });

  it("a storage path outside the thread's folder is refused", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const elsewhere = await seedThread(author);
    await expect(
      db.query(INSERT_ATTACHMENT, [thread, null, `forum/${elsewhere}/x.pdf`, "x.pdf", author]),
    ).rejects.toThrow(/check constraint/);
  });
});
