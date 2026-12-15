import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

// The Word This Week, Task 1 (migration 20261221000100): word_drafts, its
// admin-only read policy and the publish/skip functions.

type ChurchRole = "admin" | "leadership" | "staff" | "member";

const FAR = "2999-01-01";
const TITLE = "The Word This Week: See (December 20, 2026)";
const BODY = "Sunday's message in short.";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, role: ChurchRole = "staff"): Promise<string> {
  const privileged = role === "admin" || role === "leadership";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = 'approved', church_role = $2::church_role, mfa_required_from = $3::date where id = $1",
    [rows[0].id, role, privileged ? FAR : null],
  );
  return rows[0].id;
}

async function seedDraft(serviceDate = "2026-12-20"): Promise<string> {
  const svc = await asService(db);
  const rows = await svc<{ id: string }>(
    "insert into public.word_drafts (service_date, title, body) values ($1, 'Draft title', 'Draft body') returning id",
    [serviceDate],
  );
  return rows[0].id;
}

async function draft(id: string) {
  const { rows } = await db.query<{
    status: string;
    thread_id: string | null;
    decided_by: string | null;
    decided_at: string | null;
    title: string;
    body: string;
  }>("select status, thread_id, decided_by, decided_at, title, body from public.word_drafts where id = $1", [id]);
  return rows[0];
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await db.query<{ n: number }>(sql, params);
  return rows[0].n;
}

async function failure(promise: Promise<unknown>): Promise<{ code?: string; message: string } | undefined> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; message: string };
    return { code: e.code, message: e.message };
  }
  return undefined;
}

function publish(q: Query, id: string, title = TITLE, body = BODY) {
  return q<{ thread: string }>("select public.publish_word_draft($1, $2, $3) as thread", [id, title, body]);
}

function skip(q: Query, id: string) {
  return q("select public.skip_word_draft($1)", [id]);
}

describe("who sees drafts", () => {
  it("admins at aal2 can read drafts; staff and admins at aal1 see none", async () => {
    const admin = await person("a@kclc.test", "admin");
    const staff = await person("s@kclc.test");
    await seedDraft();

    const read = "select count(*)::int as n from public.word_drafts";
    expect((await (await asUser(db, admin, { aal: "aal2" }))<{ n: number }>(read))[0].n).toBe(1);
    expect((await (await asUser(db, admin, { aal: "aal1" }))<{ n: number }>(read))[0].n).toBe(0);
    expect((await (await asUser(db, staff, { aal: "aal2" }))<{ n: number }>(read))[0].n).toBe(0);
  });

  it("no signed-in role can insert or delete a draft", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    const inserted = await failure(
      q("insert into public.word_drafts (service_date, title, body) values ('2026-12-27', 'T', 'B')"),
    );
    expect(inserted?.code).toBe("42501");

    const deleted = await failure(q("delete from public.word_drafts where id = $1", [id]));
    expect(deleted?.code).toBe("42501");
    expect(await count("select count(*)::int as n from public.word_drafts")).toBe(1);
  });

  it("an admin at aal2 can't update a draft directly", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    const updated = await failure(
      q("update public.word_drafts set status = 'posted', title = 'Hacked' where id = $1", [id]),
    );
    expect(updated?.code).toBe("42501");
    expect(await draft(id)).toMatchObject({ status: "draft", title: "Draft title" });
  });
});

describe("publish_word_draft", () => {
  it("publishes once", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    const [{ thread }] = await publish(q, id);
    expect(thread).toMatch(/^[0-9a-f-]{36}$/);

    const { rows } = await db.query<{ category: string; author_id: string; title: string; body: string }>(
      "select category::text, author_id, title, body from public.forum_threads",
    );
    expect(rows).toEqual([{ category: "general", author_id: admin, title: TITLE, body: BODY }]);

    const after = await draft(id);
    expect(after).toMatchObject({ status: "posted", thread_id: thread, decided_by: admin, title: TITLE, body: BODY });
    expect(after.decided_at).not.toBeNull();

    const [{ thread: again }] = await publish(q, id, "Another title", "Another body");
    expect(again).toBe(thread);
    expect(await count("select count(*)::int as n from public.forum_threads")).toBe(1);
  });

  it("refuses staff and admins at aal1", async () => {
    const admin = await person("a@kclc.test", "admin");
    const staff = await person("s@kclc.test");
    const id = await seedDraft();

    for (const q of [await asUser(db, admin, { aal: "aal1" }), await asUser(db, staff, { aal: "aal2" })]) {
      const err = await failure(publish(q, id));
      expect(err?.message).toContain("not allowed");
      expect((await failure(skip(q, id)))?.message).toContain("not allowed");
    }
    expect(await count("select count(*)::int as n from public.forum_threads")).toBe(0);
    expect((await draft(id)).status).toBe("draft");
  });

  it("won't publish a skipped draft", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    await skip(q, id);
    const err = await failure(publish(q, id));
    expect(err?.message).toContain("already decided");
    expect(await count("select count(*)::int as n from public.forum_threads")).toBe(0);
  });

  it("rejects a title over 120 or a body over 10000 characters", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    expect((await failure(publish(q, id, "x".repeat(121))))?.code).toBe("23514");
    expect((await failure(publish(q, id, "  ab  ")))?.code).toBe("23514");
    expect((await failure(publish(q, id, TITLE, "x".repeat(10001))))?.code).toBe("23514");
    expect((await failure(publish(q, id, TITLE, "")))?.code).toBe("23514");
    expect((await failure(publish(q, id, TITLE, "   \n\t ")))?.code).toBe("23514");
    expect(await count("select count(*)::int as n from public.forum_threads")).toBe(0);
    expect((await draft(id)).status).toBe("draft");
  });
});

describe("skip_word_draft", () => {
  it("skip marks the draft skipped and records who", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    await skip(q, id);
    const after = await draft(id);
    expect(after).toMatchObject({ status: "skipped", decided_by: admin, thread_id: null });
    expect(after.decided_at).not.toBeNull();
  });

  it("another admin at aal2 can read who decided, through RLS", async () => {
    const admin = await person("decider@kclc.test", "admin");
    const other = await person("other@kclc.test", "admin");
    const id = await seedDraft();
    await skip(await asUser(db, admin, { aal: "aal2" }), id);
    const who = "select p.full_name from public.word_drafts d join public.profiles p on p.id = d.decided_by where d.id = $1";
    const q = await asUser(db, other, { aal: "aal2" });
    expect(await q<{ full_name: string }>(who, [id])).toEqual([{ full_name: "decider" }]);
  });

  it("won't skip a posted draft", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    await publish(q, id);
    expect((await failure(skip(q, id)))?.message).toContain("already decided");
    expect((await draft(id)).status).toBe("posted");
  });
});

describe("round 1 hardening", () => {
  it("keeps the body as typed when it has surrounding whitespace", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    await publish(q, id, TITLE, "  Body with spaces \n");
    expect((await draft(id)).body).toBe("  Body with spaces \n");
  });

  it("refuses to republish a posted draft whose thread was hard-deleted", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });

    const [{ thread }] = await publish(q, id);
    await db.query("delete from public.forum_threads where id = $1", [thread]);
    expect(await draft(id)).toMatchObject({ status: "posted", thread_id: null });

    const err = await failure(publish(q, id));
    expect(err?.code).toBe("55000");
    expect(err?.message).toContain("already decided");
    expect(await count("select count(*)::int as n from public.forum_threads")).toBe(0);
  });

  it("the service role can't reopen or overwrite a decided draft", async () => {
    const admin = await person("a@kclc.test", "admin");
    const posted = await seedDraft("2026-12-20");
    const skipped = await seedDraft("2026-12-27");
    const q = await asUser(db, admin, { aal: "aal2" });
    await publish(q, posted);
    await skip(q, skipped);

    const svc = await asService(db);
    for (const [id, sql] of [
      [posted, "update public.word_drafts set body = 'Overwritten' where id = $1"],
      [posted, "update public.word_drafts set status = 'draft' where id = $1"],
      [skipped, "update public.word_drafts set status = 'draft' where id = $1"],
      [skipped, "update public.word_drafts set title = 'Overwritten' where id = $1"],
    ] as const) {
      expect((await failure(svc(sql, [id])))?.code).toBe("55000");
    }
    // The migration role (superuser) is refused too.
    expect((await failure(db.query("update public.word_drafts set body = 'x' where id = $1", [posted])))?.code).toBe(
      "55000",
    );
    expect(await draft(posted)).toMatchObject({ status: "posted", body: BODY });
    expect(await draft(skipped)).toMatchObject({ status: "skipped", title: "Draft title" });
  });

  it("the service role can still edit a waiting draft", async () => {
    const id = await seedDraft();
    const svc = await asService(db);
    await svc("update public.word_drafts set body = 'New body', reminded_at = now() where id = $1", [id]);
    expect((await draft(id)).body).toBe("New body");
  });

  it("the database stamps updated_at on every change to a waiting draft, whatever the writer sends", async () => {
    const id = await seedDraft();
    const svc = await asService(db);
    await svc("update public.word_drafts set body = 'New body', updated_at = '2000-01-01' where id = $1", [id]);
    const { rows } = await db.query<{ stale: boolean; fresh: boolean }>(
      "select updated_at < '2001-01-01' as stale, updated_at >= now() - interval '1 minute' as fresh from public.word_drafts where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ stale: false, fresh: true });
  });

  it("writing only reminded_at on a waiting draft leaves updated_at alone", async () => {
    const id = await seedDraft();
    await db.query("alter table public.word_drafts disable trigger user");
    await db.query("update public.word_drafts set updated_at = '2026-12-21T12:00:00Z' where id = $1", [id]);
    await db.query("alter table public.word_drafts enable trigger user");

    const svc = await asService(db);
    await svc("update public.word_drafts set reminded_at = now() where id = $1", [id]);
    const { rows } = await db.query<{ reminded: boolean; same: boolean }>(
      "select reminded_at is not null as reminded, updated_at = '2026-12-21T12:00:00Z'::timestamptz as same from public.word_drafts where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ reminded: true, same: true });

    // Content plus reminded_at together is still a content change.
    await svc("update public.word_drafts set body = 'Changed', reminded_at = now() where id = $1", [id]);
    const after = await db.query<{ same: boolean }>(
      "select updated_at = '2026-12-21T12:00:00Z'::timestamptz as same from public.word_drafts where id = $1",
      [id],
    );
    expect(after.rows[0].same).toBe(false);
  });

  it("the thread set-null on a posted draft still works and leaves updated_at alone", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });
    const [{ thread }] = await publish(q, id);
    // Back-date the decided row's stamp, as if it was published long ago.
    await db.query("alter table public.word_drafts disable trigger user");
    await db.query("update public.word_drafts set updated_at = '2026-12-21T12:00:00Z' where id = $1", [id]);
    await db.query("alter table public.word_drafts enable trigger user");

    await db.query("delete from public.forum_threads where id = $1", [thread]);
    const { rows } = await db.query<{ thread_id: string | null; status: string; same: boolean }>(
      "select thread_id, status, updated_at = '2026-12-21T12:00:00Z'::timestamptz as same from public.word_drafts where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ thread_id: null, status: "posted", same: true });
  });

  it("anon can't read drafts or run either function", async () => {
    const id = await seedDraft();
    const anon = await asAnon(db);
    expect((await failure(anon("select * from public.word_drafts")))?.code).toBe("42501");
    expect((await failure(publish(anon, id)))?.code).toBe("42501");
    expect((await failure(skip(anon, id)))?.code).toBe("42501");
  });

  it("the service role can't run either function", async () => {
    const id = await seedDraft();
    const svc = await asService(db);
    expect((await failure(publish(svc, id)))?.code).toBe("42501");
    expect((await failure(skip(svc, id)))?.code).toBe("42501");
  });

  it("an unknown draft id raises P0002", async () => {
    const admin = await person("a@kclc.test", "admin");
    const q = await asUser(db, admin, { aal: "aal2" });
    const missing = "00000000-0000-4000-8000-000000000000";
    expect((await failure(publish(q, missing)))?.code).toBe("P0002");
    expect((await failure(skip(q, missing)))?.code).toBe("P0002");
  });
});

describe("round 2: decided drafts can't be deleted", () => {
  async function decided(): Promise<{ posted: string; skipped: string }> {
    const admin = await person("a@kclc.test", "admin");
    const posted = await seedDraft("2026-12-20");
    const skipped = await seedDraft("2026-12-27");
    const q = await asUser(db, admin, { aal: "aal2" });
    await publish(q, posted);
    await skip(q, skipped);
    return { posted, skipped };
  }

  it("the service role can't delete a posted row", async () => {
    const { posted } = await decided();
    const svc = await asService(db);
    expect((await failure(svc("delete from public.word_drafts where id = $1", [posted])))?.code).toBe("42501");
    expect((await draft(posted)).status).toBe("posted");
  });

  it("a superuser can't delete a posted or skipped row", async () => {
    const { posted, skipped } = await decided();
    for (const id of [posted, skipped]) {
      const err = await failure(db.query("delete from public.word_drafts where id = $1", [id]));
      expect(err?.code).toBe("55000");
    }
    expect(await count("select count(*)::int as n from public.word_drafts")).toBe(2);
  });

  it("a superuser can delete a draft row", async () => {
    const id = await seedDraft();
    await db.query("delete from public.word_drafts where id = $1", [id]);
    expect(await count("select count(*)::int as n from public.word_drafts")).toBe(0);
  });
});

describe("final review: deleting the person who decided", () => {
  async function snapshot(id: string) {
    const { rows } = await db.query<Record<string, unknown>>(
      "select to_jsonb(d) - 'decided_by' as rest, decided_by from public.word_drafts d where id = $1",
      [id],
    );
    return rows[0];
  }

  it("deleting the decider's account on a posted draft succeeds and changes nothing else", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    await publish(await asUser(db, admin, { aal: "aal2" }), id);
    const before = await snapshot(id);
    expect(before.decided_by).toBe(admin);

    await db.query("delete from auth.users where id = $1", [admin]);
    expect(await count("select count(*)::int as n from public.profiles where id = $1", [admin])).toBe(0);
    const after = await snapshot(id);
    expect(after.decided_by).toBeNull();
    expect(after.rest).toEqual(before.rest);
  });

  it("deleting the decider of a skipped draft works too", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    const q = await asUser(db, admin, { aal: "aal2" });
    await q("select public.skip_word_draft($1)", [id]);
    await db.query("delete from public.profiles where id = $1", [admin]);
    expect(await draft(id)).toMatchObject({ status: "skipped", decided_by: null });
  });

  it("thread_id and decided_by may go to null together; anything else alongside is still refused", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    await publish(await asUser(db, admin, { aal: "aal2" }), id);
    const err = await failure(db.query("update public.word_drafts set decided_by = null, title = 'Changed title' where id = $1", [id]));
    expect(err?.code).toBe("55000");
    const err2 = await failure(db.query("update public.word_drafts set decided_by = null, decided_at = null where id = $1", [id]));
    expect(err2?.code).toBe("55000");
    await db.query("update public.word_drafts set thread_id = null, decided_by = null where id = $1", [id]);
    expect(await draft(id)).toMatchObject({ status: "posted", thread_id: null, decided_by: null });
  });
});

describe("final review: a no-op write to a decided row", () => {
  it("is still refused", async () => {
    const admin = await person("a@kclc.test", "admin");
    const id = await seedDraft();
    await publish(await asUser(db, admin, { aal: "aal2" }), id);
    const err = await failure(db.query("update public.word_drafts set title = title where id = $1", [id]));
    expect(err?.code).toBe("55000");
  });
});
