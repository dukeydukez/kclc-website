import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asUser, createTestDb } from "./db";

// Migration 20261216000300: full-text columns on posts and events, and portal.search_portal.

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

async function post(author: string, title: string, body = ""): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.posts (author_id, title, body) values ($1, $2, $3) returning id",
    [author, title, body],
  );
  return rows[0].id;
}

async function event(
  author: string,
  title: string,
  opts: { notes?: string; status?: string; visibility?: string } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.events (title, notes, starts_at, ends_at, status, visibility, created_by)
     values ($1, $2, now() + interval '1 day', now() + interval '1 day 1 hour', $3::event_status, $4::event_visibility, $5)
     returning id`,
    [title, opts.notes ?? null, opts.status ?? "confirmed", opts.visibility ?? "staff", author],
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

async function reply(author: string, threadId: string, body: string): Promise<void> {
  await db.query("insert into public.forum_replies (thread_id, body, author_id) values ($1, $2, $3)", [threadId, body, author]);
}

type Hit = { section: string; id: string; title: string; at: string; rank: number };

async function search(as: string, q: string, perSection?: number, aal: "aal1" | "aal2" = "aal1"): Promise<Hit[]> {
  const run = await asUser(db, as, { aal });
  return perSection === undefined
    ? run<Hit>("select * from portal.search_portal($1)", [q])
    : run<Hit>("select * from portal.search_portal($1, $2)", [q, perSection]);
}

const ids = (hits: Hit[], section: string) => hits.filter((h) => h.section === section).map((h) => h.id);

describe("portal.search_portal", () => {
  it("finds an update by body text", async () => {
    const a = await person("a@kclc.test");
    const id = await post(a, "Watch Night", "Doors open at nine, bring a lantern.");
    await post(a, "Other", "Nothing relevant");
    const hits = await search(a, "lantern");
    expect(hits.map((h) => [h.section, h.id, h.title])).toEqual([["updates", id, "Watch Night"]]);
  });

  it("finds an event by its notes, and returns its start as the date", async () => {
    const a = await person("a@kclc.test");
    const id = await event(a, "Prayer breakfast", { notes: "Bring a tambourine for the choir." });
    const hits = await search(a, "tambourine");
    expect(ids(hits, "calendar")).toEqual([id]);
    const { rows } = await db.query<{ starts_at: Date }>("select starts_at from public.events where id = $1", [id]);
    expect(new Date(hits[0].at).getTime()).toBe(new Date(rows[0].starts_at).getTime());
  });

  it("finds a thread through a reply", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Parking", "Where do we park?");
    await reply(a, id, "The overflow lot behind the bakery works well.");
    expect(ids(await search(a, "bakery"), "forum")).toEqual([id]);
  });

  it("staff can't find a leadership-only event; leadership can", async () => {
    const a = await person("a@kclc.test");
    const lead = await person("lead@kclc.test", "leadership");
    const id = await event(lead, "Elders retreat planning", { visibility: "leadership" });
    expect(await search(a, "retreat")).toEqual([]);
    expect(ids(await search(lead, "retreat", undefined, "aal2"), "calendar")).toEqual([id]);
  });

  it("declined events and removed threads don't match", async () => {
    const a = await person("a@kclc.test");
    const admin = await person("admin@kclc.test", "admin");
    await event(a, "Declined marimba night", { status: "declined" });
    const t = await thread(a, "Marimba thread", "Body");
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [t]);
    const withReply = await thread(a, "Quiet thread", "Body");
    await reply(a, withReply, "Remember the marimba rehearsal.");
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [withReply]);
    expect(await search(a, "marimba")).toEqual([]);
    // An admin can read removed threads, but search still leaves them out.
    expect(await search(admin, "marimba", undefined, "aal2")).toEqual([]);
  });

  it("a removed reply doesn't surface its thread", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Parking", "Where do we park?");
    await reply(a, id, "The overflow lot behind the bakery works well.");
    await db.query("update public.forum_replies set removed_at = now()");
    expect(await search(a, "bakery")).toEqual([]);
  });

  it("returns a thread once however many parts match", async () => {
    const a = await person("a@kclc.test");
    const id = await thread(a, "Banquet", "Banquet seating");
    await reply(a, id, "Banquet tickets");
    expect(ids(await search(a, "banquet"), "forum")).toEqual([id]);
  });

  it("ranks the better match first, then the newer", async () => {
    const a = await person("a@kclc.test");
    const body = await post(a, "Weekly note", "The choir meets Thursday.");
    const title = await post(a, "Choir rehearsal", "Thursday.");
    expect(ids(await search(a, "choir"), "updates")).toEqual([title, body]);
    const older = await post(a, "Hymn night", "x");
    const newer = await post(a, "Hymn night", "x");
    await db.query("update public.posts set created_at = now() - interval '2 days' where id = $1", [older]);
    expect(ids(await search(a, "hymn"), "updates")).toEqual([newer, older]);
  });

  it("caps each section and signals more", async () => {
    const a = await person("a@kclc.test");
    for (let i = 0; i < 5; i++) await post(a, `Harvest update ${i}`);
    await post(a, "Harvest thanks");
    await event(a, "Harvest supper");
    const hits = await search(a, "harvest", 3);
    // p_per_section + 1 rows tell the app there's more.
    expect(ids(hits, "updates")).toHaveLength(4);
    expect(ids(hits, "calendar")).toHaveLength(1);
    expect(await search(a, "harvest")).toHaveLength(7);
  });

  it.each(["'", '"', "-", "a & b", "%_", "   "])("odd input %j doesn't error", async (q) => {
    const a = await person("a@kclc.test");
    await post(a, "Anything", "Body");
    await expect(search(a, q)).resolves.toBeInstanceOf(Array);
  });

  it("the search columns are generated, so an app write can't set them", async () => {
    const a = await person("a@kclc.test");
    const id = await post(a, "Title", "Body");
    await expect(db.query("update public.posts set search = null where id = $1", [id])).rejects.toThrow();
    await db.query("update public.posts set title = 'Renamed lantern' where id = $1", [id]);
    expect(ids(await search(a, "lantern"), "updates")).toEqual([id]);
  });

  it("anon can't call it", async () => {
    const q = await asAnon(db);
    await expect(q("select * from portal.search_portal('x')")).rejects.toMatchObject({ code: "42501" });
  });
});
