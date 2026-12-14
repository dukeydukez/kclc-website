import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb, type Query } from "./db";

// Migration 20261216000400: a super admin at aal2 edits anyone's live thread
// (title, body, category) or reply (body). Non-author edits are audited as
// forum.edit; a category change sets edited_at for anyone.

type Role = "super_admin" | "admin" | "staff";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, role: Role = "staff"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = 'approved', church_role = $2::church_role,
            mfa_required_from = case when $2::text in ('super_admin', 'admin') then '2999-01-01'::date end
      where id = $1`,
    [rows[0].id, role],
  );
  return rows[0].id;
}

async function seedThread(author: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_threads (category, title, body, author_id) values ('general', 'Media Needs', 'Body', $1) returning id",
    [author],
  );
  return rows[0].id;
}

async function seedReply(author: string, thread: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_replies (thread_id, body, author_id) values ($1, 'Reply', $2) returning id",
    [thread, author],
  );
  return rows[0].id;
}

type ThreadState = { title: string; body: string; category: string; author_id: string; edited_at: string | null };

async function threadState(id: string): Promise<ThreadState> {
  const { rows } = await db.query<ThreadState>(
    "select title, body, category::text as category, author_id, edited_at from public.forum_threads where id = $1",
    [id],
  );
  return rows[0];
}

type AuditRow = { action: string; target_type: string; target_id: string; actor_id: string; detail: Record<string, unknown> };

async function audits(action = "forum.edit"): Promise<AuditRow[]> {
  const { rows } = await db.query<AuditRow>(
    "select action, target_type, target_id, actor_id, detail from public.audit_log where action = $1 order by id",
    [action],
  );
  return rows;
}

async function errorOf(promise: Promise<unknown>): Promise<{ code?: string; message?: string } | undefined> {
  try {
    await promise;
  } catch (error) {
    return error as { code?: string; message?: string };
  }
  return undefined;
}

const EDIT_THREAD =
  "update public.forum_threads set title = 'Media needs for January', body = 'New body', category = 'ideas' where id = $1 returning id";
const EDIT_REPLY = "update public.forum_replies set body = 'Edited reply' where id = $1 returning id";

describe("super admin edits anyone's forum post", () => {
  let author: string;
  let sup: string;
  let thread: string;
  let reply: string;

  beforeEach(async () => {
    author = await person("celine@kclc.test");
    sup = await person("sup@kclc.test", "super_admin");
    thread = await seedThread(author);
    reply = await seedReply(author, thread);
  });

  it("at aal2 changes another person's thread title, body and category; the author stays and edited_at is set", async () => {
    const q = await asUser(db, sup, { aal: "aal2" });
    expect(await q(EDIT_THREAD, [thread])).toHaveLength(1);
    const after = await threadState(thread);
    expect(after).toMatchObject({ title: "Media needs for January", body: "New body", category: "ideas", author_id: author });
    expect(after.edited_at).not.toBeNull();
  });

  it("at aal2 changes another person's reply body; the author stays and edited_at is set", async () => {
    const q = await asUser(db, sup, { aal: "aal2" });
    expect(await q(EDIT_REPLY, [reply])).toHaveLength(1);
    const { rows } = await db.query<{ body: string; author_id: string; edited_at: string | null }>(
      "select body, author_id, edited_at from public.forum_replies where id = $1",
      [reply],
    );
    expect(rows[0]).toMatchObject({ body: "Edited reply", author_id: author });
    expect(rows[0].edited_at).not.toBeNull();
  });

  it("can't change the author or created date", async () => {
    const q = await asUser(db, sup, { aal: "aal2" });
    const err = await errorOf(q("update public.forum_threads set author_id = $2 where id = $1", [thread, sup]));
    expect(err?.code).toBe("42501");
  });

  it("at aal1 matches nothing and changes nothing", async () => {
    const q = await asUser(db, sup);
    expect(await q(EDIT_THREAD, [thread])).toHaveLength(0);
    expect(await q(EDIT_REPLY, [reply])).toHaveLength(0);
    expect(await threadState(thread)).toMatchObject({ title: "Media Needs", category: "general", edited_at: null });
    expect(await audits()).toHaveLength(0);
  });

  it("a plain admin at aal2 is refused: only the author can edit this post", async () => {
    const admin = await person("admin@kclc.test", "admin");
    const q = await asUser(db, admin, { aal: "aal2" });
    for (const [sql, id] of [[EDIT_THREAD, thread], [EDIT_REPLY, reply]]) {
      const err = await errorOf(q(sql, [id]));
      expect(err?.code).toBe("42501");
      expect(err?.message).toContain("only the author can edit this post");
    }
    expect(await audits()).toHaveLength(0);
  });

  it("a staff member changes nothing on someone else's post", async () => {
    const staff = await person("staff@kclc.test");
    const q = await asUser(db, staff, { aal: "aal2" });
    expect(await q(EDIT_THREAD, [thread])).toHaveLength(0);
    expect(await q(EDIT_REPLY, [reply])).toHaveLength(0);
    expect(await threadState(thread)).toMatchObject({ title: "Media Needs", category: "general" });
  });

  it("a removed thread or reply can't be edited until it's restored", async () => {
    const q = await asUser(db, sup, { aal: "aal2" });
    await q("update public.forum_threads set removed_at = now() where id = $1", [thread]);
    await q("update public.forum_replies set removed_at = now() where id = $1", [reply]);
    for (const [sql, id] of [[EDIT_THREAD, thread], [EDIT_REPLY, reply]]) {
      const err = await errorOf(q(sql, [id]));
      expect(err?.message).toContain("only the author can edit this post");
    }
    await q("update public.forum_threads set removed_at = null where id = $1", [thread]);
    expect(await q(EDIT_THREAD, [thread])).toHaveLength(1);
  });

  it("writes one forum.edit audit row per non-author edit, with the fields and the category move", async () => {
    const q = await asUser(db, sup, { aal: "aal2" });
    await q(EDIT_THREAD, [thread]);
    await q("update public.forum_threads set body = 'Only the body' where id = $1", [thread]);
    await q(EDIT_REPLY, [reply]);
    expect(await audits()).toEqual([
      {
        action: "forum.edit",
        target_type: "forum_thread",
        target_id: thread,
        actor_id: sup,
        detail: { fields: ["title", "body", "category"], from_category: "general", to_category: "ideas" },
      },
      { action: "forum.edit", target_type: "forum_thread", target_id: thread, actor_id: sup, detail: { fields: ["body"] } },
      { action: "forum.edit", target_type: "forum_reply", target_id: reply, actor_id: sup, detail: { fields: ["body"] } },
    ]);
  });
});

describe("author edits", () => {
  it("are not audited, and a category-only change sets edited_at", async () => {
    const author = await person("celine@kclc.test");
    const thread = await seedThread(author);
    const reply = await seedReply(author, thread);
    const q = await asUser(db, author);
    expect(await q("update public.forum_threads set category = 'ideas' where id = $1 returning id", [thread])).toHaveLength(1);
    const after = await threadState(thread);
    expect(after.category).toBe("ideas");
    expect(after.edited_at).not.toBeNull();
    await q(EDIT_THREAD, [thread]);
    await q(EDIT_REPLY, [reply]);
    expect(await audits()).toHaveLength(0);
  });

  it("a super admin editing their own post is not audited", async () => {
    const sup = await person("sup@kclc.test", "super_admin");
    const thread = await seedThread(sup);
    const q = await asUser(db, sup, { aal: "aal2" });
    await q(EDIT_THREAD, [thread]);
    expect(await audits()).toHaveLength(0);
  });
});
