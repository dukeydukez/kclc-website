import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asUser, createTestDb } from "./db";

// Migration 20261216000200: full-text columns and portal.search_forum.

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, role = "staff"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = 'approved', church_role = $2::church_role,
            mfa_required_from = case when $2 = 'staff' then null else '2999-01-01'::date end
      where id = $1`,
    [rows[0].id, role],
  );
  return rows[0].id;
}

async function thread(author: string, title: string, body = "Body"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_threads (category, title, body, author_id) values ('general', $1, $2, $3) returning id",
    [title, body, author],
  );
  return rows[0].id;
}

async function reply(author: string, threadId: string, body: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_replies (thread_id, body, author_id) values ($1, $2, $3) returning id",
    [threadId, body, author],
  );
  return rows[0].id;
}

async function search(as: string, q: string, aal: "aal1" | "aal2" = "aal1"): Promise<string[]> {
  const run = await asUser(db, as, { aal });
  const rows = await run<{ search_forum: string }>("select portal.search_forum($1)", [q]);
  return rows.map((r) => r.search_forum);
}

describe("portal.search_forum", () => {
  it("finds a thread by a word in its body", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Sunday setup", "Who can bring extension cords for the youth room?");
    await thread(a, "Other", "Nothing relevant");
    expect(await search(a, "extension cords")).toEqual([id]);
  });

  it("finds a thread by a stemmed word in its title", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Worship team rehearsal", "Thursday");
    expect(await search(a, "worshipping")).toEqual([id]);
  });

  it("finds a thread through a reply", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Parking", "Where do we park?");
    await reply(a, id, "The overflow lot behind the bakery works well.");
    expect(await search(a, "bakery")).toEqual([id]);
  });

  it("a removed reply doesn't match", async () => {
    const a = await person("a@kclc.test");
    const admin = await person("admin@kclc.test", "admin");
    const id = await thread(a, "Parking", "Where do we park?");
    const r = await reply(a, id, "The overflow lot behind the bakery works well.");
    await db.query("update public.forum_replies set removed_at = now() where id = $1", [r]);
    expect(await search(a, "bakery")).toEqual([]);
    // An admin can read the removed reply, but it still doesn't surface the thread.
    expect(await search(admin, "bakery", "aal2")).toEqual([]);
  });

  it("staff can't find a thread they can't see", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const id = await thread(a, "Hidden thread about tambourines", "Body");
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [id]);
    expect(await search(b, "tambourines")).toEqual([]);
    expect(await search(a, "tambourines")).toEqual([]);
  });

  it("staff don't find a thread through a reply on a removed thread", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const id = await thread(a, "Quiet thread", "Body");
    await reply(a, id, "Remember the marimba rehearsal.");
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [id]);
    expect(await search(b, "marimba")).toEqual([]);
  });

  it("an admin at aal2 finds a removed thread, as the list shows it", async () => {
    const a = await person("a@kclc.test");
    const admin = await person("admin@kclc.test", "admin");
    const id = await thread(a, "Hidden thread about tambourines", "Body");
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [id]);
    expect(await search(admin, "tambourines", "aal2")).toEqual([id]);
  });

  it("returns each thread once however many parts match", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Banquet", "Banquet seating");
    await reply(a, id, "Banquet tickets");
    expect(await search(a, "banquet")).toEqual([id]);
  });

  it("supports quotes and minus words", async () => {
    const a = await person("a@kclc.test");
    const one = await thread(a, "Food drive", "bring canned goods");
    await thread(a, "Food truck", "canned drinks too");
    expect(await search(a, '"canned goods" -truck')).toEqual([one]);
  });

  it.each(["'", '"', "-", "a & b", "%_"])("odd input %j doesn't error", async (q) => {
    const a = await person("a@kclc.test");
    await thread(a, "Anything", "Body");
    await expect(search(a, q)).resolves.toBeInstanceOf(Array);
  });

  it("the search columns are generated, so a trigger or app write can't set them", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Title", "Body");
    await expect(db.query("update public.forum_threads set search = null where id = $1", [id])).rejects.toThrow();
    await db.query("update public.forum_threads set title = 'Renamed lantern' where id = $1", [id]);
    expect(await search(a, "lantern")).toEqual([id]);
  });

  it("anon can't call it", async () => {
    const q = await asAnon(db);
    await expect(q("select portal.search_forum('x')")).rejects.toMatchObject({ code: "42501" });
  });
});
