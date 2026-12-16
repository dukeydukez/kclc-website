import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb, type Query } from "./db";

// Migration 20261224000200: the push outbox, the source triggers, the drain
// RPCs, birthday queueing, pruning and the pg_cron schedule.

type Role = "super_admin" | "admin" | "leadership" | "staff";

let db: PGlite;
let svc: Query;

// Fixtures: three approved staff with devices, one approved staff without a
// device, one pending, one suspended (both given a device directly, so only
// their status keeps them out), one leadership, one super admin and one
// content admin, all with devices.
let s1: string, s2: string, s3: string, nodev: string, pending: string, suspended: string;
let lead: string, sa: string, admin: string;

async function person(email: string, opts: { role?: Role; status?: string } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = $3::account_status, church_role = $2::church_role,
            mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership')
              then '2999-01-01'::date end
      where id = $1`,
    [rows[0].id, role, opts.status ?? "approved"],
  );
  return rows[0].id;
}

async function device(profile: string, tag = ""): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, device_label)
     values ($1::uuid, 'https://web.push.apple.com/' || $1::text || $2::text, repeat('A', 87), repeat('a', 22), 'iPhone')
     returning id`,
    [profile, tag],
  );
  return rows[0].id;
}

beforeEach(async () => {
  db = await createTestDb();
  svc = await asService(db);
  s1 = await person("s1@kclc.test");
  s2 = await person("s2@kclc.test");
  s3 = await person("s3@kclc.test");
  nodev = await person("nodev@kclc.test");
  pending = await person("pending@kclc.test", { status: "pending" });
  suspended = await person("suspended@kclc.test", { status: "suspended" });
  lead = await person("lead@kclc.test", { role: "leadership" });
  sa = await person("sa@kclc.test", { role: "super_admin" });
  admin = await person("admin@kclc.test", { role: "admin" });
  for (const id of [s1, s2, s3, pending, suspended, lead, sa, admin]) await device(id);
});

afterEach(async () => {
  await db.close();
});

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

type Row = {
  id: string;
  profile_id: string;
  category: string;
  variant: string;
  ref_id: string | null;
  item_count: number | null;
  dedupe_key: string;
  status: string;
  attempts: number;
};

async function outbox(where = "true", params: unknown[] = []): Promise<Row[]> {
  return (
    await db.query<Row>(
      `select id, profile_id, category::text, variant, ref_id, item_count, dedupe_key, status::text, attempts
         from public.push_outbox where ${where} order by created_at, profile_id`,
      params,
    )
  ).rows;
}
const recipients = async (where = "true", params: unknown[] = []) =>
  (await outbox(where, params)).map((r) => r.profile_id).sort();
const sorted = (...ids: string[]) => [...ids].sort();

async function post(author: string | null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.posts (title, body, author_id) values ('Title', 'Body', $1) returning id",
    [author],
  );
  return rows[0].id;
}

async function thread(author: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_threads (category, title, body, author_id) values ('general', 'T', 'B', $1) returning id",
    [author],
  );
  return rows[0].id;
}

async function reply(threadId: string, author: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_replies (thread_id, body, author_id) values ($1, 'Reply', $2) returning id",
    [threadId, author],
  );
  return rows[0].id;
}

async function event(createdBy: string | null, owner: string | null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.events (title, starts_at, ends_at, created_by, owner_id, status)
     values ('Event', now() + interval '7 days', now() + interval '7 days 2 hours', $1, $2, 'proposed')
     returning id`,
    [createdBy, owner],
  );
  return rows[0].id;
}

async function ministry(name: string, members: [string, "lead" | "team"][]): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $2) returning id",
    [name.toLowerCase(), name],
  );
  for (const [id, role] of members) {
    await db.query(
      "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3::ministry_role)",
      [rows[0].id, id, role],
    );
  }
  return rows[0].id;
}

async function planComment(ministryId: string, author: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.plan_comments (ministry_id, section, body, author_id)
     values ($1, 1, 'A thought', $2) returning id`,
    [ministryId, author],
  );
  return rows[0].id;
}

async function setPref(profile: string, column: string, on: boolean): Promise<void> {
  await db.query(
    `insert into public.push_prefs (profile_id, ${column}) values ($1, $2)
     on conflict (profile_id) do update set ${column} = excluded.${column}`,
    [profile, on],
  );
}

type QueueOpts = {
  category?: string;
  variant?: string;
  ref?: string | null;
  status?: string;
  sendAfter?: string;
  claimedAgo?: string | null;
  attempts?: number;
  createdAgo?: string;
};
let seq = 0;
async function queue(profile: string, o: QueueOpts = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.push_outbox
       (profile_id, category, variant, ref_id, dedupe_key, status, send_after, claimed_at, attempts, created_at)
     values ($1, $2::public.push_category, $3, $4, $5, $6::public.push_outbox_status,
             coalesce($7::timestamptz, now()), now() - $8::interval, $9, now() - $10::interval)
     returning id`,
    [
      profile,
      o.category ?? "test",
      o.variant ?? "new",
      o.ref ?? null,
      `fixture:${++seq}`,
      o.status ?? "queued",
      o.sendAfter ?? null,
      o.claimedAgo ?? null,
      o.attempts ?? 0,
      o.createdAgo ?? "0 seconds",
    ],
  );
  return rows[0].id;
}

type Claimed = {
  id: string;
  profile_id: string;
  category: string;
  variant: string;
  ref_id: string | null;
  link_id: string | null;
  item_count: number | null;
  badge: number;
  subscriptions: { id: string; endpoint: string; p256dh: string; auth: string }[];
};
const CLAIM = "select * from portal.claim_push_batch($1, $2::timestamptz)";
const claim = (limit = 50, quietUntil: string | null = null) => svc<Claimed>(CLAIM, [limit, quietUntil]);
const finish = (results: unknown) => svc("select portal.finish_push($1::jsonb)", [JSON.stringify(results)]);

describe("updates", () => {
  it("a new post queues every approved person with a device except the author", async () => {
    // Through the API as the leadership author, so the definer trigger runs under authenticated.
    const q = await asUser(db, lead, { aal: "aal2" });
    const [{ id }] = await q<{ id: string }>(
      "insert into public.posts (title, body, author_id) values ('T', 'B', $1) returning id",
      [lead],
    );
    expect(await recipients()).toEqual(sorted(s1, s2, s3, sa, admin));
    const rows = await outbox();
    expect(new Set(rows.map((r) => `${r.category}/${r.variant}/${r.ref_id}/${r.dedupe_key}/${r.status}`))).toEqual(
      new Set([`updates/new/${id}/post:${id}/queued`]),
    );
  });

  it("nobody without a device, with updates off, pending or suspended", async () => {
    await setPref(s2, "updates", false);
    await post(s1);
    const got = await recipients();
    expect(got).toEqual(sorted(s3, lead, sa, admin));
    for (const id of [s1, s2, nodev, pending, suspended]) expect(got).not.toContain(id);
  });

  it("a post inserted by the service role (Word This Week) queues everyone with a device", async () => {
    await svc("insert into public.posts (title, body, author_id) values ('Word', 'Body', null)");
    expect(await recipients()).toEqual(sorted(s1, s2, s3, lead, sa, admin));
  });
});

describe("forum", () => {
  it("a reply queues the thread author and earlier repliers, not the replier", async () => {
    const t = await thread(s1);
    const r1 = await reply(t, s2);
    expect(await recipients("ref_id = $1", [r1])).toEqual([s1]);
    const r2 = await reply(t, s3);
    expect(await recipients("ref_id = $1", [r2])).toEqual(sorted(s1, s2));
    expect((await outbox("ref_id = $1", [r2])).every((r) => r.category === "forum_replies" && r.variant === "new")).toBe(
      true,
    );
  });

  it("a removed earlier reply's author isn't queued", async () => {
    const t = await thread(s1);
    const r1 = await reply(t, s2);
    await db.query("update public.forum_replies set removed_at = now() where id = $1", [r1]);
    const r2 = await reply(t, s3);
    expect(await recipients("ref_id = $1", [r2])).toEqual([s1]);
  });

  it("a reply in a removed thread queues nobody", async () => {
    const t = await thread(s1);
    await reply(t, s2);
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [t]);
    const before = (await outbox()).length;
    await reply(t, s3);
    expect(await outbox()).toHaveLength(before);
  });

  it("two replies queue two rows (distinct dedupe keys)", async () => {
    const t = await thread(s1);
    const r1 = await reply(t, s2);
    const r2 = await reply(t, s2);
    const rows = await outbox("profile_id = $1", [s1]);
    expect(rows.map((r) => r.dedupe_key).sort()).toEqual([`reply:${r1}`, `reply:${r2}`].sort());
  });
});

describe("events", () => {
  it("approving queues created_by and owner_id once each, not the approver", async () => {
    const q = await asUser(db, lead, { aal: "aal2" });
    const same = await event(s1, s1);
    const withLead = await event(s2, lead);
    await q("update public.events set status = 'confirmed' where id = $1", [same]);
    await q("update public.events set status = 'confirmed' where id = $1", [withLead]);
    expect(await recipients("ref_id = $1", [same])).toEqual([s1]);
    expect(await recipients("ref_id = $1", [withLead])).toEqual([s2]);
    const rows = await outbox();
    expect(rows.every((r) => r.category === "event_decisions" && r.variant === "approved")).toBe(true);
    expect(rows.find((r) => r.ref_id === same)?.dedupe_key).toMatch(new RegExp(`^event:${same}:confirmed:\\d+$`));
  });

  it("an approver who is neither creator nor owner but is approved_by is still excluded (service-role decision)", async () => {
    const e = await event(s1, s2);
    // A trusted writer decides on someone's behalf: auth.uid() is null, approved_by names the approver.
    await db.query("update public.events set status = 'confirmed', approved_by = $2 where id = $1", [e, s2]);
    expect(await recipients("ref_id = $1", [e])).toEqual([s1]);
  });

  it("declining queues variant declined", async () => {
    const e = await event(s1, s2);
    await db.query("update public.events set status = 'declined' where id = $1", [e]);
    const rows = await outbox("ref_id = $1", [e]);
    expect(rows.map((r) => r.profile_id).sort()).toEqual(sorted(s1, s2));
    expect(rows.every((r) => r.variant === "declined")).toBe(true);
  });

  it("confirmed to confirmed, and edits that don't change status, queue nothing", async () => {
    const e = await event(s1, s2);
    await db.query("update public.events set status = 'confirmed' where id = $1", [e]);
    expect(await outbox()).toHaveLength(2);
    await db.query("update public.events set status = 'confirmed' where id = $1", [e]);
    await db.query("update public.events set title = 'Renamed' where id = $1", [e]);
    await db.query("update public.events set status = status, notes = 'x' where id = $1", [e]);
    expect(await outbox()).toHaveLength(2);
  });

  it("proposed to confirmed, back to proposed, then confirmed again (with a new approved_at) queues two rows per recipient", async () => {
    const e = await event(s1, s2);
    // guard_event stamps approved_at with now(); switch it off so each decision
    // carries a chosen approved_at, 5 ms apart (the key keeps milliseconds).
    await db.query("alter table public.events disable trigger guard_event");
    const decide = (status: string, at: string | null) =>
      db.query("update public.events set status = $2::event_status, approved_at = $3::timestamptz where id = $1", [
        e,
        status,
        at,
      ]);
    await decide("confirmed", "2027-01-04T15:00:00.000Z");
    await decide("proposed", null);
    await decide("confirmed", "2027-01-04T15:00:00.005Z");
    await db.query("alter table public.events enable trigger guard_event");
    const rows = await outbox("ref_id = $1", [e]);
    expect(new Set(rows.map((r) => r.dedupe_key))).toEqual(
      new Set([`event:${e}:confirmed:1799074800000`, `event:${e}:confirmed:1799074800005`]),
    );
    expect(rows.filter((r) => r.profile_id === s1)).toHaveLength(2);
    expect(rows.filter((r) => r.profile_id === s2)).toHaveLength(2);
  });
});

describe("plans", () => {
  it("a comment queues the ministry's approved members except the author", async () => {
    const m = await ministry("Youth", [
      [s1, "lead"],
      [s2, "team"],
      [s3, "team"],
      [pending, "team"],
      [nodev, "team"],
    ]);
    const c = await planComment(m, s3);
    const rows = await outbox();
    expect(rows.map((r) => r.profile_id).sort()).toEqual(sorted(s1, s2));
    expect(rows.every((r) => r.category === "plan_reviews" && r.variant === "comment" && r.ref_id === m)).toBe(true);
    expect(rows[0].dedupe_key).toBe(`plan-comment:${c}`);
  });

  it("marking final queues variant final; reopening queues reopened", async () => {
    const m = await ministry("Youth", [
      [s1, "lead"],
      [s2, "team"],
    ]);
    await db.query("update public.ministry_plans set status = 'final' where ministry_id = $1", [m]);
    expect((await outbox()).map((r) => `${r.profile_id}/${r.variant}`).sort()).toEqual(
      [`${s1}/final`, `${s2}/final`].sort(),
    );
    await db.query("update public.ministry_plans set status = 'revised' where ministry_id = $1", [m]);
    expect((await outbox("variant = 'reopened'")).map((r) => r.profile_id).sort()).toEqual(sorted(s1, s2));
    // A status change that doesn't touch final queues nothing.
    await db.query("update public.ministry_plans set status = 'initial' where ministry_id = $1", [m]);
    expect(await outbox()).toHaveLength(4);
  });

  it("a reviewer outside the ministry isn't queued", async () => {
    const m = await ministry("Youth", [
      [s1, "lead"],
      [s2, "team"],
    ]);
    await planComment(m, lead);
    expect(await recipients()).toEqual(sorted(s1, s2));
    await planComment(m, s1);
    expect(await recipients()).not.toContain(lead);
  });
});

describe("sign-ups", () => {
  it("email confirmation on a pending profile queues super admins only, not content admins or leadership", async () => {
    const newcomer = await person("new@kclc.test", { status: "pending" });
    await db.query("update public.profiles set email_confirmed = true where id = $1", [newcomer]);
    const rows = await outbox();
    expect(rows.map((r) => r.profile_id)).toEqual([sa]);
    expect(rows[0]).toMatchObject({
      category: "admin_signups",
      variant: "new",
      ref_id: null,
      dedupe_key: `signup:${newcomer}`,
    });
  });

  it("confirmation on an approved profile queues nothing", async () => {
    await db.query("update public.profiles set email_confirmed = true where id = $1", [s1]);
    expect(await outbox()).toHaveLength(0);
  });
});

describe("robustness", () => {
  it("guard: when enqueue_push raises, the post insert still succeeds", async () => {
    await db.exec(`
      create or replace function portal.enqueue_push(
        p_recipients uuid[], p_actor uuid, p_category public.push_category, p_variant text,
        p_ref uuid, p_count smallint, p_dedupe text)
      returns int language plpgsql set search_path = '' as $$
      begin
        raise exception 'boom';
      end;
      $$;
    `);
    const id = await post(s1);
    expect((await db.query("select id from public.posts where id = $1", [id])).rows).toHaveLength(1);
    expect(await outbox()).toHaveLength(0);
  });
});

describe("status trigger", () => {
  it("offboarding deletes the person's queued and sending rows, keeps sent rows, and deletes subscriptions", async () => {
    await queue(s1, { status: "queued" });
    await queue(s1, { status: "sending", claimedAgo: "1 minute" });
    const sent = await queue(s1, { status: "sent" });
    const other = await queue(s2, { status: "queued" });
    await (await asUser(db, sa, { aal: "aal2" }))("select portal.offboard_person($1, null)", [s1]);
    expect((await outbox()).map((r) => r.id).sort()).toEqual([sent, other].sort());
    expect((await db.query("select 1 from public.push_subscriptions where profile_id = $1", [s1])).rows).toHaveLength(0);
  });
});

describe("birthdays", () => {
  async function birthday(id: string, month: number, day: number): Promise<void> {
    await db.query("update public.profiles set birthday_month = $2, birthday_day = $3 where id = $1", [id, month, day]);
  }
  const run = (at: string) => svc<{ n: number }>("select portal.queue_birthday_pushes($1::timestamptz) as n", [at]);

  beforeEach(async () => {
    for (const id of [s1, s2, s3]) await setPref(id, "birthdays", true);
  });

  it("at 13:00 UTC on 2027-03-04 (08:00 Toronto) nothing is queued; at 14:00 UTC (09:00 Toronto) a March 4 birthday queues every opted-in person but the birthday person, with item_count 1", async () => {
    await birthday(s2, 3, 4);
    expect(await run("2027-03-04T13:00:00Z")).toEqual([{ n: 0 }]);
    expect(await outbox()).toHaveLength(0);
    expect(await run("2027-03-04T14:00:00Z")).toEqual([{ n: 2 }]);
    const rows = await outbox();
    expect(rows.map((r) => r.profile_id).sort()).toEqual(sorted(s1, s3));
    expect(
      rows.every(
        (r) =>
          r.category === "birthdays" &&
          r.variant === "new" &&
          r.item_count === 1 &&
          r.ref_id === null &&
          r.dedupe_key === "birthday:2027-03-04",
      ),
    ).toBe(true);
  });

  it("a Feb 29 birthday queues on 2027-02-28 and not on 2028-02-28", async () => {
    await birthday(s2, 2, 29);
    expect(await run("2027-02-28T14:00:00Z")).toEqual([{ n: 2 }]);
    expect(await run("2028-02-28T14:00:00Z")).toEqual([{ n: 0 }]);
    expect(await run("2028-02-29T14:00:00Z")).toEqual([{ n: 2 }]);
  });

  it("counts several birthdays and leaves the birthday person's own out of their count", async () => {
    await birthday(s2, 3, 4);
    await birthday(s3, 3, 4);
    await run("2027-03-04T14:00:00Z");
    const counts = Object.fromEntries((await outbox()).map((r) => [r.profile_id, r.item_count]));
    expect(counts).toEqual({ [s1]: 2, [s2]: 1, [s3]: 1 });
  });

  it("running twice the same day queues nothing new", async () => {
    await birthday(s2, 3, 4);
    await run("2027-03-04T14:00:00Z");
    expect(await run("2027-03-04T14:30:00Z")).toEqual([{ n: 0 }]);
    expect(await outbox()).toHaveLength(2);
  });

  it("a suspended person's birthday isn't counted", async () => {
    // Suspension clears the birthday; set it again directly so only the status filter keeps it out.
    await birthday(suspended, 3, 4);
    expect(await run("2027-03-04T14:00:00Z")).toEqual([{ n: 0 }]);
  });

  it("birthdays are off by default: nobody without a prefs row is queued", async () => {
    await birthday(s1, 3, 4);
    await run("2027-03-04T14:00:00Z");
    const got = await recipients();
    expect(got).toEqual(sorted(s2, s3));
    for (const id of [lead, sa, admin]) expect(got).not.toContain(id);
  });
});

describe("test alerts", () => {
  it("queue_test_push allows three an hour, then 54000", async () => {
    const q = await asUser(db, s1);
    for (let i = 0; i < 3; i++) await q("select portal.queue_test_push()");
    expect(await sqlState(q("select portal.queue_test_push()"))).toBe("54000");
    const rows = await outbox();
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.category === "test" && r.profile_id === s1 && r.dedupe_key.startsWith("test:"))).toBe(
      true,
    );
    // An hour later the window has room again.
    await db.query("update public.push_outbox set created_at = now() - interval '61 minutes'");
    await q("select portal.queue_test_push()");
  });

  it("refuses pending people with 42501", async () => {
    expect(await sqlState((await asUser(db, pending))("select portal.queue_test_push()"))).toBe("42501");
    expect(await outbox()).toHaveLength(0);
  });
});

describe("drain RPCs", () => {
  it("claim_push_batch returns due rows with subscriptions and badge, marks them sending, adds an attempt", async () => {
    const p = await post(s1);
    const second = await device(s2, "-mac");
    const rows = await claim();
    expect(rows.map((r) => r.profile_id).sort()).toEqual(sorted(s2, s3, lead, sa, admin));
    const mine = rows.find((r) => r.profile_id === s2)!;
    expect(mine).toMatchObject({ category: "updates", variant: "new", ref_id: p, link_id: p, item_count: null });
    expect(mine.badge).toBe(1);
    expect(mine.subscriptions.map((s) => s.id)).toContain(second);
    expect(mine.subscriptions).toHaveLength(2);
    expect(Object.keys(mine.subscriptions[0]).sort()).toEqual(["auth", "endpoint", "id", "p256dh"]);
    const after = await outbox();
    expect(after.every((r) => r.status === "sending" && r.attempts === 1)).toBe(true);
  });

  it("a claimed row isn't returned by a second claim", async () => {
    await post(s1);
    expect((await claim()).length).toBe(5);
    expect(await claim()).toEqual([]);
    const { rows } = await db.query<{ def: string }>(
      "select pg_get_functiondef('portal.claim_push_batch(int, timestamptz)'::regprocedure) as def",
    );
    expect(rows[0].def.toLowerCase()).toMatch(/for update skip locked/);
  });

  it("every write in claim_push_batch locks its rows with for update skip locked, so a nudge and the sweep can't deadlock", async () => {
    // PGlite runs one connection, so the locking form is pinned from the source.
    const { rows } = await db.query<{ def: string }>(
      "select pg_get_functiondef('portal.claim_push_batch(int, timestamptz)'::regprocedure) as def",
    );
    const body = rows[0].def.toLowerCase().replace(/--.*$/gm, "");
    const updates = body.match(/update public\.push_outbox/g) ?? [];
    expect(updates).toHaveLength(4);
    expect((body.match(/for update skip locked/g) ?? []).length).toBe(4);
    for (const chunk of body.split(/update public\.push_outbox/).slice(1)) {
      expect(chunk.slice(0, chunk.indexOf(";"))).toMatch(/where o\.id in \(|from picked/);
    }
  });

  it("rows with send_after in the future aren't claimed", async () => {
    await queue(s1, { sendAfter: new Date(Date.now() + 3_600_000).toISOString() });
    expect(await claim()).toEqual([]);
    expect((await outbox())[0].status).toBe("queued");
  });

  it("respects p_limit", async () => {
    await post(s1);
    expect(await claim(2)).toHaveLength(2);
    expect(await outbox("status = 'queued'")).toHaveLength(3);
  });

  it("with p_quiet_until set, due non-test rows move to that time and aren't returned; test rows are still claimed", async () => {
    await post(s1);
    const test = await queue(s2, { category: "test" });
    const until = new Date(Date.now() + 8 * 3_600_000).toISOString();
    const rows = await claim(50, until);
    expect(rows.map((r) => r.id)).toEqual([test]);
    const { rows: held } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.push_outbox where category = 'updates' and status = 'queued' and send_after = $1::timestamptz",
      [until],
    );
    expect(held[0].n).toBe(5);
  });

  it("a stale non-test sending row during quiet hours is held, not returned", async () => {
    const stale = await queue(s1, { category: "updates", ref: await post(null), status: "sending", claimedAgo: "10 minutes" });
    await db.query("delete from public.push_outbox where id <> $1", [stale]);
    const until = new Date(Date.now() + 8 * 3_600_000).toISOString();
    expect(await claim(50, until)).toEqual([]);
    const { rows } = await db.query<{ status: string; held: boolean }>(
      "select status::text, send_after = $2::timestamptz as held from public.push_outbox where id = $1",
      [stale, until],
    );
    expect(rows).toEqual([{ status: "queued", held: true }]);
  });

  it("push_due is false with nothing due, true with a due row and true with a stale sending row", async () => {
    const due = async () => (await svc<{ due: boolean }>("select portal.push_due() as due"))[0].due;
    expect(await due()).toBe(false);
    await queue(s1, { sendAfter: new Date(Date.now() + 3_600_000).toISOString() });
    await queue(s1, { status: "sending", claimedAgo: "1 minute" });
    expect(await due()).toBe(false);
    const stale = await queue(s1, { status: "sending", claimedAgo: "6 minutes" });
    expect(await due()).toBe(true);
    await db.query("delete from public.push_outbox where id = $1", [stale]);
    await queue(s1);
    expect(await due()).toBe(true);
  });

  it("skip_due_push marks due rows skipped and leaves future rows queued", async () => {
    const future = await queue(s1, { sendAfter: new Date(Date.now() + 3_600_000).toISOString() });
    await queue(s1);
    await queue(s2);
    await queue(s2, { status: "sending", claimedAgo: "6 minutes" });
    const fresh = await queue(s3, { status: "sending", claimedAgo: "1 minute" });
    expect(await svc("select portal.skip_due_push() as n")).toEqual([{ n: 3 }]);
    const rows = await outbox();
    expect(rows.find((r) => r.id === future)?.status).toBe("queued");
    expect(rows.find((r) => r.id === fresh)?.status).toBe("sending");
    expect(rows.filter((r) => r.status === "skipped")).toHaveLength(3);
  });

  it("a sending row older than five minutes is reclaimed", async () => {
    const stale = await queue(s1, { status: "sending", claimedAgo: "6 minutes", attempts: 1 });
    const fresh = await queue(s2, { status: "sending", claimedAgo: "1 minute", attempts: 1 });
    const rows = await claim();
    expect(rows.map((r) => r.id)).toEqual([stale]);
    const after = await outbox();
    expect(after.find((r) => r.id === stale)).toMatchObject({ status: "sending", attempts: 2 });
    expect(after.find((r) => r.id === fresh)).toMatchObject({ status: "sending", attempts: 1 });
  });

  it("a row for a since-suspended recipient, a deleted post, a removed reply or a person with no device left is marked skipped", async () => {
    const t = await thread(s1);
    const r = await reply(t, s2);
    const p = await post(s1);
    await db.query("delete from public.push_outbox");
    await db.query("update public.profiles set status = 'suspended' where id = $1", [s3]);
    const forSuspended = await queue(s3, { category: "updates", ref: p });
    const forDeleted = await queue(s2, { category: "updates", ref: p });
    const forRemoved = await queue(s1, { category: "forum_replies", ref: r });
    const forNoDevice = await queue(nodev, { category: "test" });
    const keep = await queue(admin, { category: "test" });
    const notSuper = await queue(admin, { category: "admin_signups" });
    await db.query("delete from public.posts where id = $1", [p]);
    await db.query("update public.forum_replies set removed_at = now() where id = $1", [r]);
    const rows = await claim();
    expect(rows.map((x) => x.id)).toEqual([keep]);
    const after = await outbox();
    for (const id of [forSuspended, forDeleted, forRemoved, forNoDevice, notSuper]) {
      expect(after.find((x) => x.id === id)?.status, id).toBe("skipped");
    }
  });

  it("a reply whose thread was removed is skipped; deleted events and ministries are skipped", async () => {
    const t = await thread(s1);
    const r = await reply(t, s2);
    const e = await event(s1, s2);
    const m = await ministry("Youth", [[s1, "lead"]]);
    await db.query("delete from public.push_outbox");
    const a = await queue(s1, { category: "forum_replies", ref: r });
    const b = await queue(s1, { category: "event_decisions", variant: "approved", ref: e });
    const c = await queue(s1, { category: "plan_reviews", variant: "comment", ref: m });
    await db.query("update public.forum_threads set removed_at = now() where id = $1", [t]);
    await db.query("delete from public.events where id = $1", [e]);
    await db.query("delete from public.ministries where id = $1", [m]);
    expect(await claim()).toEqual([]);
    expect((await outbox()).filter((x) => [a, b, c].includes(x.id)).every((x) => x.status === "skipped")).toBe(true);
  });

  it("link_id is the thread id for forum replies", async () => {
    const t = await thread(s1);
    const r = await reply(t, s2);
    const [row] = await claim();
    expect(row).toMatchObject({ category: "forum_replies", ref_id: r, link_id: t, profile_id: s1 });
  });

  it("finish_push ignores a device id that belongs to someone other than the row's recipient", async () => {
    const mine = await queue(s1);
    const othersDevice = (await db.query<{ id: string }>("select id from public.push_subscriptions where profile_id = $1", [s2]))
      .rows[0].id;
    await claim();
    await finish([
      { id: mine, outcome: "dead", devices: [{ id: othersDevice, result: "gone", status: 410 }] },
    ]);
    expect((await db.query("select 1 from public.push_subscriptions where id = $1", [othersDevice])).rows).toHaveLength(1);
    await queue(s1);
    const [again] = await claim();
    await finish([{ id: again.id, outcome: "retry", devices: [{ id: othersDevice, result: "failed", status: 500 }] }]);
    await finish([{ id: again.id, outcome: "sent", devices: [{ id: othersDevice, result: "device_failed", status: 403 }] }]);
    await db.query("update public.push_subscriptions set failure_count = 2 where id = $1", [othersDevice]);
    await queue(s1);
    const [third] = await claim();
    await finish([{ id: third.id, outcome: "sent", devices: [{ id: othersDevice, result: "delivered", status: 201 }] }]);
    const { rows } = await db.query<{ failure_count: number; delivered: boolean; failed: boolean }>(
      `select failure_count, last_success_at is not null as delivered, last_failure_at is not null as failed
         from public.push_subscriptions where id = $1`,
      [othersDevice],
    );
    expect(rows).toEqual([{ failure_count: 2, delivered: false, failed: false }]);
  });

  describe("finish_push", () => {
    const sub = async (id: string) =>
      (
        await db.query<{ failure_count: number; failed: boolean; delivered: boolean }>(
          `select failure_count, last_failure_at is not null as failed, last_success_at is not null as delivered
             from public.push_subscriptions where id = $1`,
          [id],
        )
      ).rows[0];
    const s1Device = async () =>
      (await db.query<{ id: string }>("select id from public.push_subscriptions where profile_id = $1", [s1])).rows[0].id;

    it("sent sets sent_at, delivered stamps the device and resets its failures, last_status is the last device's", async () => {
      const d = await s1Device();
      const extra = await device(s1, "-2");
      await db.query("update public.push_subscriptions set failure_count = 3 where id = $1", [d]);
      const id = await queue(s1);
      await claim();
      await finish([
        {
          id,
          outcome: "sent",
          devices: [
            { id: d, result: "delivered", status: 201 },
            { id: extra, result: "failed", status: 500 },
          ],
        },
      ]);
      const { rows } = await db.query("select status::text, sent_at is not null as sent, last_status from public.push_outbox");
      expect(rows).toEqual([{ status: "sent", sent: true, last_status: 500 }]);
      expect(await sub(d)).toEqual({ failure_count: 0, failed: false, delivered: true });
      // An ordinary failure is stamped but never counts against the device.
      expect(await sub(extra)).toEqual({ failure_count: 0, failed: true, delivered: false });
    });

    it("retry backs off 2, 4, 8 and 16 minutes, and the fifth attempt goes dead", async () => {
      const id = await queue(s1);
      const gaps: number[] = [];
      for (let attempt = 1; attempt <= 5; attempt++) {
        await db.query("update public.push_outbox set send_after = now() where id = $1 and status = 'queued'", [id]);
        const rows = await claim();
        expect(rows.map((r) => r.id)).toEqual([id]);
        await finish([{ id, outcome: "retry", devices: [] }]);
        const { rows: after } = await db.query<{ status: string; mins: number; attempts: number }>(
          `select status::text, round(extract(epoch from send_after - now()) / 60)::int as mins, attempts
             from public.push_outbox where id = $1`,
          [id],
        );
        expect(after[0].attempts).toBe(attempt);
        if (attempt < 5) {
          expect(after[0].status).toBe("queued");
          gaps.push(after[0].mins);
        } else {
          expect(after[0].status).toBe("dead");
        }
      }
      expect(gaps).toEqual([2, 4, 8, 16]);
    });

    it("release requeues a claimed row with its attempt refunded, send_after unchanged and no device touched", async () => {
      const d = await s1Device();
      const id = await queue(s1);
      const before = (
        await db.query<{ send_after: string }>("select send_after::text from public.push_outbox where id = $1", [id])
      ).rows[0].send_after;
      expect((await claim()).map((r) => r.id)).toEqual([id]);
      // Devices on a release are ignored: the row was never sent.
      await finish([{ id, outcome: "release", devices: [{ id: d, result: "gone", status: 410 }] }]);
      const { rows } = await db.query<{ status: string; attempts: number; send_after: string; last_status: number | null }>(
        "select status::text, attempts, send_after::text, last_status from public.push_outbox where id = $1",
        [id],
      );
      expect(rows[0]).toEqual({ status: "queued", attempts: 0, send_after: before, last_status: null });
      expect(await sub(d)).toEqual({ failure_count: 0, failed: false, delivered: false });
      // Due again at once, so the next claim takes it.
      expect((await claim()).map((r) => r.id)).toEqual([id]);
    });

    it("release never marks a row dead, however often it happens, and never takes attempts below zero", async () => {
      const id = await queue(s1);
      for (let i = 0; i < 7; i++) {
        expect((await claim()).map((r) => r.id)).toEqual([id]);
        await finish([{ id, outcome: "release", devices: [] }]);
      }
      expect((await db.query("select status::text, attempts from public.push_outbox where id = $1", [id])).rows).toEqual([
        { status: "queued", attempts: 0 },
      ]);
      await db.query("update public.push_outbox set status = 'sending', attempts = 0, claimed_at = now() where id = $1", [id]);
      await finish([{ id, outcome: "release", devices: [] }]);
      expect((await db.query("select attempts from public.push_outbox where id = $1", [id])).rows).toEqual([{ attempts: 0 }]);
    });

    it("release after four retries keeps the row alive for its fifth real attempt", async () => {
      const id = await queue(s1);
      for (let attempt = 1; attempt <= 4; attempt++) {
        await db.query("update public.push_outbox set send_after = now() where id = $1 and status = 'queued'", [id]);
        await claim();
        await finish([{ id, outcome: "retry", devices: [] }]);
      }
      await db.query("update public.push_outbox set send_after = now() where id = $1", [id]);
      await claim();
      await finish([{ id, outcome: "release", devices: [] }]);
      expect((await db.query("select status::text, attempts from public.push_outbox where id = $1", [id])).rows).toEqual([
        { status: "queued", attempts: 4 },
      ]);
    });

    it("dead sets dead; gone deletes the subscription", async () => {
      const d = await s1Device();
      const id = await queue(s1);
      await claim();
      await finish([{ id, outcome: "dead", devices: [{ id: d, result: "gone", status: 410 }] }]);
      expect((await outbox())[0].status).toBe("dead");
      expect(await sub(d)).toBeUndefined();
    });

    it("device_failed counts; a fifth device_failed with no success since deletes the subscription", async () => {
      const d = await s1Device();
      for (let i = 1; i <= 5; i++) {
        const id = await queue(s1);
        await claim();
        await finish([{ id, outcome: "retry", devices: [{ id: d, result: "device_failed", status: 403 }] }]);
        if (i < 5) expect((await sub(d)).failure_count).toBe(i);
      }
      expect(await sub(d)).toBeUndefined();
    });

    it("four ordinary failures then one device_failed leave the device", async () => {
      const d = await s1Device();
      for (let i = 1; i <= 5; i++) {
        const id = await queue(s1);
        await claim();
        await finish([{ id, outcome: "retry", devices: [{ id: d, result: i < 5 ? "failed" : "device_failed", status: 500 }] }]);
      }
      expect(await sub(d)).toEqual({ failure_count: 1, failed: true, delivered: false });
    });

    it("a success between device_failed results starts the count again", async () => {
      const d = await s1Device();
      const step = async (result: string) => {
        const id = await queue(s1);
        await claim();
        await finish([{ id, outcome: "sent", devices: [{ id: d, result, status: 403 }] }]);
      };
      for (let i = 0; i < 4; i++) await step("device_failed");
      await step("delivered");
      for (let i = 0; i < 4; i++) await step("device_failed");
      expect((await sub(d)).failure_count).toBe(4);
    });

    it("config leaves the device untouched", async () => {
      const d = await s1Device();
      const id = await queue(s1);
      await claim();
      await finish([{ id, outcome: "retry", devices: [{ id: d, result: "config", status: 403 }] }]);
      expect(await sub(d)).toEqual({ failure_count: 0, failed: false, delivered: false });
    });

    it("refuses an unknown outcome or device result with 22023", async () => {
      const id = await queue(s1);
      await claim();
      expect(await sqlState(finish([{ id, outcome: "maybe", devices: [] }]))).toBe("22023");
      expect(await sqlState(finish([{ id, outcome: "sent", devices: [{ id, result: "odd" }] }]))).toBe("22023");
      expect(await sqlState(finish({ id }))).toBe("22023");
    });
  });

  it("prune_push deletes 31-day-old outbox rows and subscriptions unseen and undelivered for 61 days, and keeps one seen 61 days ago that delivered yesterday", async () => {
    const old = await queue(s1, { status: "sent", createdAgo: "31 days" });
    const recent = await queue(s1, { status: "sent", createdAgo: "29 days" });
    const stale = await device(s2, "-stale");
    const kept = await device(s2, "-kept");
    await db.query("update public.push_subscriptions set last_seen_at = now() - interval '61 days' where id in ($1, $2)", [
      stale,
      kept,
    ]);
    await db.query("update public.push_subscriptions set last_success_at = now() - interval '1 day' where id = $1", [kept]);
    const [{ r }] = await svc<{ r: { outbox: number; subscriptions: number } }>("select portal.prune_push() as r");
    expect(r).toEqual({ outbox: 1, subscriptions: 1 });
    expect((await outbox()).map((x) => x.id)).toEqual([recent]);
    expect((await outbox("id = $1", [old]))).toHaveLength(0);
    const { rows } = await db.query<{ id: string }>("select id from public.push_subscriptions where id in ($1, $2)", [
      stale,
      kept,
    ]);
    expect(rows.map((x) => x.id)).toEqual([kept]);
  });
});

describe("push_outbox access", () => {
  it("authenticated and anon have no table privileges; RLS is on", async () => {
    for (const role of ["authenticated", "anon"]) {
      for (const privilege of ["select", "insert", "update", "delete"]) {
        const { rows } = await db.query<{ ok: boolean }>(
          "select has_table_privilege($1, 'public.push_outbox', $2) as ok",
          [role, privilege],
        );
        expect(rows[0].ok, `${role} ${privilege}`).toBe(false);
      }
    }
    await queue(s1);
    expect(await sqlState((await asUser(db, s1))("select id from public.push_outbox"))).toBe("42501");
    const { rows } = await db.query<{ rls: boolean }>(
      "select relrowsecurity as rls from pg_class where oid = 'public.push_outbox'::regclass",
    );
    expect(rows[0].rls).toBe(true);
  });

  it("refuses an unknown variant, an item_count over 99 and a dedupe key over 120 characters (23514)", async () => {
    const insert = (variant: string, count: number | null, key: string) =>
      db.query(
        "insert into public.push_outbox (profile_id, category, variant, item_count, dedupe_key) values ($1, 'test', $2, $3, $4)",
        [s1, variant, count, key],
      );
    expect(await sqlState(insert("shout", null, "a"))).toBe("23514");
    expect(await sqlState(insert("new", 100, "b"))).toBe("23514");
    expect(await sqlState(insert("new", null, "x".repeat(121)))).toBe("23514");
  });
});

describe("catalog grants", () => {
  const PERSON_RPCS = [
    "forget_push_endpoint",
    "my_badge_count",
    "queue_test_push",
    "save_push_subscription",
    "set_push_pref",
    "touch_push_subscription",
  ];

  async function catalog() {
    const { rows } = await db.query<{
      proname: string;
      authed: boolean;
      anon: boolean;
      service: boolean;
      pub: boolean;
      trigger: boolean;
    }>(
      `select p.proname,
              has_function_privilege('authenticated', p.oid, 'execute') as authed,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('service_role', p.oid, 'execute') as service,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                       where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub,
              p.prorettype = 'trigger'::regtype as trigger
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'portal' and p.proname ~ '(push|badge)'
        order by p.proname`,
    );
    return rows;
  }

  it("authenticated executes exactly the six person RPCs; anon executes none", async () => {
    const rows = await catalog();
    expect(rows.filter((r) => r.authed).map((r) => r.proname)).toEqual(PERSON_RPCS);
    expect(rows.filter((r) => r.anon)).toEqual([]);
    expect(rows.filter((r) => r.pub)).toEqual([]);
  });

  it("every other (push|badge) function is service_role only, and trigger functions have no execute grant", async () => {
    const rows = await catalog();
    const names = rows.map((r) => r.proname);
    for (const name of [
      "badge_counts",
      "claim_push_batch",
      "enqueue_push",
      "finish_push",
      "prune_push",
      "push_due",
      "push_pref_on",
      "queue_birthday_pushes",
      "skip_due_push",
    ]) {
      expect(names).toContain(name);
      expect(rows.find((r) => r.proname === name)?.service, name).toBe(true);
    }
    const triggers = rows.filter((r) => r.trigger);
    expect(triggers.map((r) => r.proname).sort()).toEqual(
      [
        "drop_push_on_status_change",
        "push_on_event_decision",
        "push_on_forum_reply",
        "push_on_plan_comment",
        "push_on_plan_status",
        "push_on_post",
        "push_on_signup_confirmed",
        "stamp_push_prefs",
      ].sort(),
    );
    for (const t of triggers) expect(t, t.proname).toMatchObject({ authed: false, anon: false, service: false });
  });

  it("service_role has select, insert, update and delete on all three tables", async () => {
    for (const table of ["public.push_subscriptions", "public.push_prefs", "public.push_outbox"]) {
      for (const privilege of ["select", "insert", "update", "delete"]) {
        const { rows } = await db.query<{ ok: boolean }>("select has_table_privilege('service_role', $1, $2) as ok", [
          table,
          privilege,
        ]);
        expect(rows[0].ok, `${table} ${privilege}`).toBe(true);
      }
    }
  });
});

describe("schedule", () => {
  it("the migration applies in PGlite without pg_cron (warning only)", async () => {
    const { rows } = await db.query<{ ok: boolean }>("select to_regclass('public.push_outbox') is not null as ok");
    expect(rows[0].ok).toBe(true);
    const sql = await readFile(
      path.resolve(__dirname, "../../../supabase/migrations/20261224000200_portal_push_outbox.sql"),
      "utf8",
    );
    expect(sql).toContain("pg_available_extensions where name = 'pg_cron'");
    expect(sql).toContain("cron.schedule('portal-push-birthdays', '0 * * * *', 'select portal.queue_birthday_pushes()')");
    expect(sql).toContain("cron.schedule('portal-push-prune', '30 8 * * *', 'select portal.prune_push()')");
    const code = sql.replace(/--.*$/gm, "");
    expect(code).not.toMatch(/pg_net|net\.http/);
  });
});
