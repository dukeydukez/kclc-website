import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

// Task 15a: pin rule, church-wide post limit, log pruning and the owner's
// delete of their own orphaned upload.

type ChurchRole = "admin" | "leadership" | "staff" | "member";

const BUCKET = "portal-files";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, role: ChurchRole = "staff", mfaFrom: string | null = null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = 'approved', church_role = $2::church_role, mfa_required_from = coalesce($3::date, case when $2::church_role in ('admin', 'leadership') then '2999-01-01'::date end) where id = $1",
    [rows[0].id, role, mfaFrom],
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

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)", [
    ministryId,
    profileId,
    role,
  ]);
}

async function postBy(author: string, ministryId: string | null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.posts (ministry_id, author_id, title) values ($1, $2, 'Update') returning id",
    [ministryId, author],
  );
  return rows[0].id;
}

const PIN = "update public.posts set pinned = $2 where id = $1 returning id";

async function pinned(id: string): Promise<boolean> {
  const { rows } = await db.query<{ pinned: boolean }>("select pinned from public.posts where id = $1", [id]);
  return rows[0].pinned;
}

describe("stamp_post pin rule", () => {
  it("refuses a pin from the staff author of a ministry post", async () => {
    const youth = await ministry("youth");
    const staff = await person("staff@kclc.test");
    await join(youth, staff, "team");
    // Staff can't create a ministry post through the API; it exists as if a lead wrote it and handed it over.
    const id = await postBy(staff, youth);
    await expect((await asUser(db, staff))(PIN, [id, true])).rejects.toThrow(/pin/);
    expect(await pinned(id)).toBe(false);
  });

  it("refuses a pin from the lead of a different ministry", async () => {
    const youth = await ministry("youth");
    const choir = await ministry("choir");
    const author = await person("author@kclc.test");
    const otherLead = await person("choirlead@kclc.test");
    await join(choir, otherLead, "lead");
    const id = await postBy(author, youth);
    // RLS hides the row from them for update, so nothing changes either way.
    const rows = await (await asUser(db, otherLead))(PIN, [id, true]).catch(() => []);
    expect(rows).toEqual([]);
    expect(await pinned(id)).toBe(false);
  });

  it("refuses a pin from a lead who wrote a church-wide post (admins only)", async () => {
    const youth = await ministry("youth");
    const lead = await person("lead@kclc.test", "leadership");
    await join(youth, lead, "lead");
    const id = await postBy(lead, null);
    await expect((await asUser(db, lead))(PIN, [id, true])).rejects.toThrow(/pin/);
    expect(await pinned(id)).toBe(false);
  });

  it("lets the lead of the same ministry pin and unpin", async () => {
    const youth = await ministry("youth");
    const author = await person("author@kclc.test");
    const lead = await person("lead@kclc.test");
    await join(youth, lead, "lead");
    const id = await postBy(author, youth);
    const q = await asUser(db, lead);
    expect(await q(PIN, [id, true])).toHaveLength(1);
    expect(await pinned(id)).toBe(true);
    expect(await q(PIN, [id, false])).toHaveLength(1);
    expect(await pinned(id)).toBe(false);
  });

  it("lets an admin pin a ministry post and a church-wide post", async () => {
    const youth = await ministry("youth");
    const author = await person("author@kclc.test", "leadership");
    const admin = await person("admin@kclc.test", "admin");
    const ministryPost = await postBy(author, youth);
    const churchWide = await postBy(author, null);
    const q = await asUser(db, admin);
    expect(await q(PIN, [ministryPost, true])).toHaveLength(1);
    expect(await q(PIN, [churchWide, true])).toHaveLength(1);
  });

  it("refuses an insert that arrives already pinned unless the caller may pin", async () => {
    const lead = await person("lead@kclc.test", "leadership");
    const insertPinned = "insert into public.posts (ministry_id, author_id, title, pinned) values (null, $1, 'x', true)";
    await expect((await asUser(db, lead))(insertPinned, [lead])).rejects.toThrow(/pin/);
  });

  describe("moving a post can't carry or add a pin the caller couldn't set", () => {
    const MOVE = "update public.posts set ministry_id = $2, pinned = $3 where id = $1 returning ministry_id, pinned";

    async function leadOfA() {
      const a = await ministry("youth");
      const b = await ministry("choir");
      const lead = await person("lead@kclc.test", "leadership");
      await join(a, lead, "lead");
      return { a, b, lead };
    }

    it("(a) the lead of A can't move their own A post to church-wide and pin it in one update", async () => {
      const { a, lead } = await leadOfA();
      const id = await postBy(lead, a);
      await expect((await asUser(db, lead))(MOVE, [id, null, true])).rejects.toThrow(/pin/);
      expect(await pinned(id)).toBe(false);
    });

    it("(b) the lead of A can't move an already-pinned A post to church-wide", async () => {
      const { a, lead } = await leadOfA();
      const id = await postBy(lead, a);
      await db.query("update public.posts set pinned = true where id = $1", [id]);
      await expect((await asUser(db, lead))(MOVE, [id, null, true])).rejects.toThrow(/pin|ministry/);
      const { rows } = await db.query<{ ministry_id: string | null }>("select ministry_id from public.posts where id = $1", [id]);
      expect(rows[0].ministry_id).toBe(a);
    });

    it("(c) the lead of A can't move a pinned A post to ministry B they don't lead", async () => {
      const { a, b, lead } = await leadOfA();
      const id = await postBy(lead, a);
      await db.query("update public.posts set pinned = true where id = $1", [id]);
      await expect((await asUser(db, lead))(MOVE, [id, b, true])).rejects.toThrow(/pin|ministry/);
      const { rows } = await db.query<{ ministry_id: string | null }>("select ministry_id from public.posts where id = $1", [id]);
      expect(rows[0].ministry_id).toBe(a);
    });

    it("(d) an admin can move and pin in one update", async () => {
      const { a } = await leadOfA();
      const author = await person("author@kclc.test");
      const admin = await person("admin@kclc.test", "admin");
      const id = await postBy(author, a);
      expect(await (await asUser(db, admin))(MOVE, [id, null, true])).toEqual([{ ministry_id: null, pinned: true }]);
    });

    it("the lead of A can still move an unpinned A post to church-wide", async () => {
      const { a, lead } = await leadOfA();
      const id = await postBy(lead, a);
      expect(await (await asUser(db, lead))(MOVE, [id, null, false])).toEqual([{ ministry_id: null, pinned: false }]);
    });
  });

  it("still lets the staff author edit words without touching the pin", async () => {
    const youth = await ministry("youth");
    const staff = await person("staff@kclc.test");
    const id = await postBy(staff, youth);
    const rows = await (await asUser(db, staff))("update public.posts set title = 'New' where id = $1 returning id", [id]);
    expect(rows).toHaveLength(1);
  });
});

const ANNOUNCE = "select portal.record_announcement() as ok";

async function announce(q: Query): Promise<boolean> {
  return (await q<{ ok: boolean }>(ANNOUNCE))[0].ok;
}

async function announcements(sender: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    "select count(*)::int as n from portal.announcement_log where sender_id = $1",
    [sender],
  );
  return rows[0].n;
}

describe("portal.record_announcement", () => {
  it("allows three church-wide posts in 24 hours and refuses the fourth, logging three", async () => {
    const lead = await person("lead@kclc.test", "leadership");
    const q = await asUser(db, lead);
    for (let i = 0; i < 3; i++) expect(await announce(q)).toBe(true);
    expect(await announce(q)).toBe(false);
    expect(await announcements(lead)).toBe(3);
  });

  it("counts a rolling 24 hours", async () => {
    const lead = await person("lead@kclc.test", "leadership");
    const q = await asUser(db, lead);
    for (let i = 0; i < 3; i++) await announce(q);
    await db.query("update portal.announcement_log set sent_at = now() - interval '25 hours' where sender_id = $1", [lead]);
    expect(await announce(q)).toBe(true);
  });

  it("counts per sender", async () => {
    const a = await person("a@kclc.test", "leadership");
    const b = await person("b@kclc.test", "admin");
    const qa = await asUser(db, a);
    for (let i = 0; i < 3; i++) await announce(qa);
    expect(await announce(await asUser(db, b))).toBe(true);
  });

  it("refuses staff, and logs nothing", async () => {
    const staff = await person("staff@kclc.test");
    expect(await announce(await asUser(db, staff))).toBe(false);
    expect(await announcements(staff)).toBe(0);
  });

  it("refuses leadership stuck at aal1 past their two-step date", async () => {
    const lead = await person("lead@kclc.test", "leadership", "2026-01-01");
    expect(await announce(await asUser(db, lead))).toBe(false);
    expect(await announce(await asUser(db, lead, { aal: "aal2" }))).toBe(true);
  });

  it("refuses a suspended leader", async () => {
    const lead = await person("lead@kclc.test", "leadership");
    await db.query("update public.profiles set status = 'suspended' where id = $1", [lead]);
    expect(await announce(await asUser(db, lead))).toBe(false);
  });

  it("is closed to anon, and the log has no API access", async () => {
    const lead = await person("lead@kclc.test", "leadership");
    await expect((await asAnon(db))(ANNOUNCE)).rejects.toThrow(/permission denied/);
    await expect((await asUser(db, lead))("select * from portal.announcement_log")).rejects.toThrow(/permission denied/);
    await expect(
      (await asUser(db, lead))("insert into portal.announcement_log (sender_id) values ($1)", [lead]),
    ).rejects.toThrow(/permission denied/);
  });

  it("takes no parameters", async () => {
    const { rows } = await db.query<{ n: number }>(
      "select pronargs::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'portal' and p.proname = 'record_announcement'",
    );
    expect(rows).toEqual([{ n: 0 }]);
  });
});

describe("portal.prune_logs", () => {
  it("deletes contact rows older than a day and announcement rows older than two days", async () => {
    const a = await person("a@kclc.test", "leadership");
    const b = await person("b@kclc.test");
    await db.query(
      `insert into portal.contact_log (sender_id, recipient_id, sent_at) values
         ($1, $2, now() - interval '25 hours'), ($1, $2, now() - interval '23 hours')`,
      [a, b],
    );
    await db.query(
      `insert into portal.announcement_log (sender_id, sent_at) values
         ($1, now() - interval '49 hours'), ($1, now() - interval '47 hours')`,
      [a],
    );
    await (await asService(db))("select portal.prune_logs()");
    const contacts = await db.query<{ n: number }>("select count(*)::int as n from portal.contact_log");
    const posts = await db.query<{ n: number }>("select count(*)::int as n from portal.announcement_log");
    expect(contacts.rows[0].n).toBe(1);
    expect(posts.rows[0].n).toBe(1);
  });

  it("is service_role only", async () => {
    const admin = await person("admin@kclc.test", "admin");
    await expect((await asUser(db, admin, { aal: "aal2" }))("select portal.prune_logs()")).rejects.toThrow(/permission denied/);
    await expect((await asAnon(db))("select portal.prune_logs()")).rejects.toThrow(/permission denied/);
  });
});

describe("portal.record_contact comment", () => {
  it("states the READ COMMITTED assumption next to the lock", async () => {
    const { rows } = await db.query<{ src: string }>(
      "select prosrc as src from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'portal' and p.proname = 'record_contact'",
    );
    expect(rows[0].src).toMatch(/READ COMMITTED/);
  });
});

describe("storage: an uploader removes their own orphaned object", () => {
  const DELETE = "delete from storage.objects where bucket_id = $1 and name = $2 returning id";

  async function folderFor(ministryId: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Plans', $1, 'ministry') returning id",
      [ministryId],
    );
    return rows[0].id;
  }

  async function storeObject(path: string, ownerId: string): Promise<void> {
    await db.query("insert into storage.objects (bucket_id, name, owner, owner_id) values ($1, $2, $3::uuid, $4)", [
      BUCKET,
      path,
      ownerId,
      ownerId,
    ]);
  }

  async function objects(path: string): Promise<number> {
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from storage.objects where name = $1", [path]);
    return rows[0].n;
  }

  it("lets a team member delete their own object when no files row points at it", async () => {
    const youth = await ministry("youth");
    const team = await person("team@kclc.test");
    await join(youth, team, "team");
    const folder = await folderFor(youth);
    const path = `${folder}/abc-plan.pdf`;
    await storeObject(path, team);
    expect(await (await asUser(db, team))(DELETE, [BUCKET, path])).toHaveLength(1);
    expect(await objects(path)).toBe(0);
  });

  it("keeps the object once a files row points at it", async () => {
    const youth = await ministry("youth");
    const team = await person("team@kclc.test");
    await join(youth, team, "team");
    const folder = await folderFor(youth);
    const path = `${folder}/abc-plan.pdf`;
    await storeObject(path, team);
    await db.query(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, $2, 'plan.pdf', 10, 'application/pdf', $3)`,
      [folder, path, team],
    );
    expect(await (await asUser(db, team))(DELETE, [BUCKET, path])).toHaveLength(0);
    expect(await objects(path)).toBe(1);
  });

  it("refuses someone else's orphaned object", async () => {
    const youth = await ministry("youth");
    const team = await person("team@kclc.test");
    const other = await person("other@kclc.test");
    await join(youth, team, "team");
    await join(youth, other, "team");
    const folder = await folderFor(youth);
    const path = `${folder}/abc-plan.pdf`;
    await storeObject(path, team);
    expect(await (await asUser(db, other))(DELETE, [BUCKET, path])).toHaveLength(0);
    expect(await objects(path)).toBe(1);
  });

  it("only applies in the portal bucket", async () => {
    const team = await person("team@kclc.test");
    await db.query("insert into storage.buckets (id, name) values ('other', 'other')");
    await db.query("insert into storage.objects (bucket_id, name, owner_id) values ('other', 'x/y.pdf', $1::text)", [team]);
    expect(await (await asUser(db, team))(DELETE, ["other", "x/y.pdf"])).toHaveLength(0);
  });
});
