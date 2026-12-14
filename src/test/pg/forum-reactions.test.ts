import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asUser, createTestDb } from "./db";

// Migration 20261217000100: public.forum_reactions, the reaction row under
// each thread's opening post and each reply, with an optional hand skin tone.

type Status = "pending" | "approved" | "declined" | "suspended";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

const HEART = "❤️";
const PRAY = "\u{1F64F}";
const THUMBS = "\u{1F44D}";
const RAISED = "\u{1F64C}";
const LAUGH = "\u{1F602}";
const MEDIUM = "\u{1F3FD}";
const DARK = "\u{1F3FF}";

async function person(email: string, opts: { status?: Status; role?: string } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const privileged = role === "admin" || role === "leadership";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, opts.status ?? "approved", role, privileged ? "2999-01-01" : null],
  );
  return rows[0].id;
}

async function seedThread(author: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_threads (category, title, body, author_id) values ('general', 'Hello', 'Body', $1) returning id",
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

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

const REACT_THREAD = "insert into public.forum_reactions (thread_id, emoji, skin_tone) values ($1, $2, $3) returning id, user_id";
const REACT_REPLY = "insert into public.forum_reactions (reply_id, emoji, skin_tone) values ($1, $2, $3) returning id, user_id";
const total = async () => (await db.query<{ n: number }>("select count(*)::int as n from public.forum_reactions")).rows[0].n;

describe("forum_reactions", () => {
  it("an approved person reacts to a thread and a reply, owns the row, and un-reacts", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const t = await seedThread(b);
    const r = await seedReply(b, t);
    const q = await asUser(db, a);
    const [row] = await q<{ id: string; user_id: string }>(REACT_THREAD, [t, HEART, null]);
    expect(row.user_id).toBe(a);
    await q(REACT_REPLY, [r, THUMBS, MEDIUM]);
    expect(await total()).toBe(2);
    // Another approved person sees both, with counts by emoji.
    const seen = await (await asUser(db, b))<{ emoji: string; skin_tone: string | null }>(
      "select emoji, skin_tone from public.forum_reactions order by emoji",
    );
    expect(seen).toHaveLength(2);
    expect(await q("delete from public.forum_reactions where id = $1 returning id", [row.id])).toHaveLength(1);
    expect(await total()).toBe(1);
  });

  it("can't react for someone else", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const t = await seedThread(b);
    const q = await asUser(db, a);
    expect(
      await sqlState(q("insert into public.forum_reactions (thread_id, emoji, user_id) values ($1, $2, $3)", [t, HEART, b])),
    ).toBe("42501");
  });

  it("can't delete or change someone else's reaction", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const t = await seedThread(a);
    const [row] = await (await asUser(db, b))<{ id: string }>(REACT_THREAD, [t, PRAY, null]);
    const q = await asUser(db, a);
    expect(await q("delete from public.forum_reactions where id = $1 returning id", [row.id])).toHaveLength(0);
    expect(await sqlState(q("update public.forum_reactions set emoji = $2 where id = $1", [row.id, LAUGH]))).toBe("42501");
    expect(await total()).toBe(1);
  });

  it("is one reaction per person, post and emoji; other emoji are separate", async () => {
    const a = await person("a@kclc.test");
    const t = await seedThread(a);
    const r = await seedReply(a, t);
    const q = await asUser(db, a);
    await q(REACT_THREAD, [t, THUMBS, null]);
    expect(await sqlState(q(REACT_THREAD, [t, THUMBS, DARK]))).toBe("23505");
    await q(REACT_THREAD, [t, RAISED, null]);
    await q(REACT_REPLY, [r, THUMBS, null]);
    expect(await sqlState(q(REACT_REPLY, [r, THUMBS, null]))).toBe("23505");
    expect(await total()).toBe(3);
  });

  it("pending, declined and suspended people can't react or read reactions; anon can't either", async () => {
    const a = await person("a@kclc.test");
    const t = await seedThread(a);
    await (await asUser(db, a))(REACT_THREAD, [t, HEART, null]);
    for (const status of ["pending", "declined", "suspended"] as const) {
      const p = await person(`${status}@kclc.test`, { status });
      const q = await asUser(db, p);
      expect(await sqlState(q(REACT_THREAD, [t, PRAY, null])), status).toBe("42501");
      expect(await q("select id from public.forum_reactions"), status).toHaveLength(0);
    }
    expect(await sqlState((await asAnon(db))("select id from public.forum_reactions"))).toBe("42501");
  });

  it("refuses reactions on a removed thread, a removed reply, or a reply in a removed thread", async () => {
    const a = await person("a@kclc.test");
    const t1 = await seedThread(a);
    const t2 = await seedThread(a);
    const r1 = await seedReply(a, t1);
    const r2 = await seedReply(a, t2);
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [t2]);
    await db.query("update public.forum_replies set removed_at = now() where id = $1", [r1]);
    const q = await asUser(db, a);
    expect(await sqlState(q(REACT_THREAD, [t2, HEART, null]))).toBe("42501");
    expect(await sqlState(q(REACT_REPLY, [r1, HEART, null]))).toBe("42501");
    expect(await sqlState(q(REACT_REPLY, [r2, HEART, null]))).toBe("42501");
    await q(REACT_THREAD, [t1, HEART, null]);
  });

  it("an admin can't react on a removed post either", async () => {
    const admin = await person("admin@kclc.test", { role: "admin" });
    const t = await seedThread(admin);
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [t]);
    expect(await sqlState((await asUser(db, admin, { aal: "aal2" }))(REACT_THREAD, [t, HEART, null]))).toBe("42501");
  });

  it("staff don't see reactions on a removed reply", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const t = await seedThread(a);
    const r = await seedReply(a, t);
    await (await asUser(db, a))(REACT_REPLY, [r, HEART, null]);
    await db.query("update public.forum_replies set removed_at = now() where id = $1", [r]);
    expect(await (await asUser(db, b))("select id from public.forum_reactions")).toHaveLength(0);
  });

  it("targets exactly one of a thread or a reply", async () => {
    const a = await person("a@kclc.test");
    const t = await seedThread(a);
    const r = await seedReply(a, t);
    expect(
      await sqlState(db.query("insert into public.forum_reactions (thread_id, reply_id, emoji, user_id) values ($1, $2, $3, $4)", [t, r, HEART, a])),
    ).toBe("23514");
    expect(await sqlState(db.query("insert into public.forum_reactions (emoji, user_id) values ($1, $2)", [HEART, a]))).toBe("23514");
  });

  it("only takes the five reactions", async () => {
    const a = await person("a@kclc.test");
    const t = await seedThread(a);
    const q = await asUser(db, a);
    for (const emoji of ["\u{1F525}", "❤", "heart", ""]) {
      expect(await sqlState(q(REACT_THREAD, [t, emoji, null])), emoji).toBe("23514");
    }
  });

  it("takes a skin tone only on the three hand reactions, and only the five modifiers", async () => {
    const a = await person("a@kclc.test");
    const t = await seedThread(a);
    const q = await asUser(db, a);
    for (const hand of [PRAY, THUMBS, RAISED]) await q(REACT_THREAD, [t, hand, DARK]);
    expect(await sqlState(q(REACT_THREAD, [t, HEART, MEDIUM]))).toBe("23514");
    expect(await sqlState(q(REACT_THREAD, [t, LAUGH, MEDIUM]))).toBe("23514");
    await q("delete from public.forum_reactions where emoji = $1", [THUMBS]);
    for (const tone of ["\u{1F3FA}", "\u{1F400}", "medium", "", `${MEDIUM}${MEDIUM}`]) {
      expect(await sqlState(q(REACT_THREAD, [t, THUMBS, tone])), tone).toBe("23514");
    }
    const rows = await q<{ skin_tone: string }>("select skin_tone from public.forum_reactions where emoji = $1", [PRAY]);
    expect(rows[0].skin_tone).toBe(DARK);
  });

  it("goes with its post when the post is deleted", async () => {
    const a = await person("a@kclc.test");
    const t = await seedThread(a);
    const r = await seedReply(a, t);
    const q = await asUser(db, a);
    await q(REACT_THREAD, [t, HEART, null]);
    await q(REACT_REPLY, [r, HEART, null]);
    await db.query("delete from public.forum_threads where id = $1", [t]);
    expect(await total()).toBe(0);
  });
});
