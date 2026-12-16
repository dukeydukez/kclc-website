import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

// Migration 20261224000100: push_subscriptions, push_prefs, the badge count,
// the person-facing push RPCs and the status trigger.

type Role = "super_admin" | "admin" | "leadership" | "staff";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, opts: { role?: Role; status?: string; mfaFrom?: string } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = $3::account_status, church_role = $2::church_role,
            mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership')
              then $4::date end
      where id = $1`,
    [rows[0].id, role, opts.status ?? "approved", opts.mfaFrom ?? "2999-01-01"],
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

// Real subscriptions carry an 87-character p256dh and a 22-character auth.
const P256 = (c = "A") => c.repeat(87);
const AUTH = (c = "a") => c.repeat(22);
const APPLE = (n: number | string) => `https://web.push.apple.com/device-${n}`;

const SAVE = "select portal.save_push_subscription($1, $2, $3, $4) as id";
const FORGET = "select portal.forget_push_endpoint($1, $2, $3) as r";
const TOUCH = "select portal.touch_push_subscription($1) as owned";
const SET_PREF = "select portal.set_push_pref($1::public.push_category, $2)";

async function save(q: Query, endpoint: string, p256 = P256(), auth = AUTH(), label = "iPhone"): Promise<string | null> {
  const rows = await q<{ id: string | null }>(SAVE, [endpoint, p256, auth, label]);
  return rows[0].id;
}

type SubRow = { profile_id: string; endpoint: string; p256dh: string; auth: string };
async function subs(): Promise<SubRow[]> {
  return (
    await db.query<SubRow>("select profile_id, endpoint, p256dh, auth from public.push_subscriptions order by endpoint")
  ).rows;
}
const subsOf = async (id: string) => (await subs()).filter((s) => s.profile_id === id);

describe("push_subscriptions RLS", () => {
  it("a person reads and deletes only their own subscriptions", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const qa = await asUser(db, a);
    const qb = await asUser(db, b);
    await save(qa, APPLE("a"));
    await save(qb, APPLE("b"));
    const seen = await qa<{ profile_id: string; device_label: string }>(
      "select id, profile_id, device_label, created_at, last_seen_at, last_success_at from public.push_subscriptions",
    );
    expect(seen.map((r) => r.profile_id)).toEqual([a]);
    await qa("delete from public.push_subscriptions where profile_id = $1", [b]);
    expect(await subsOf(b)).toHaveLength(1);
    await qa("delete from public.push_subscriptions where profile_id = $1", [a]);
    expect(await subsOf(a)).toHaveLength(0);
  });

  it("authenticated can't insert or update push_subscriptions directly (42501)", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    expect(
      await sqlState(
        qa(
          "insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, device_label) values ($1, $2, $3, $4, 'Mac')",
          [a, APPLE(1), P256(), AUTH()],
        ),
      ),
    ).toBe("42501");
    await save(qa, APPLE(1));
    expect(await sqlState(qa("update public.push_subscriptions set device_label = 'Mac'"))).toBe("42501");
  });

  it("authenticated can't select endpoint, p256dh or auth, even on its own row (42501)", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    await save(qa, APPLE(1));
    for (const column of ["endpoint", "p256dh", "auth", "*"]) {
      expect(await sqlState(qa(`select ${column} from public.push_subscriptions`))).toBe("42501");
    }
  });

  it("anon has no access to either table", async () => {
    const q = await asAnon(db);
    expect(await sqlState(q("select id from public.push_subscriptions"))).toBe("42501");
    expect(await sqlState(q("select profile_id from public.push_prefs"))).toBe("42501");
    expect(await sqlState(q(SAVE, [APPLE(1), P256(), AUTH(), "Mac"]))).toBe("42501");
  });

  it("pending people can't save a subscription or read prefs", async () => {
    const p = await person("p@kclc.test", { status: "pending" });
    await db.query("insert into public.push_prefs (profile_id) values ($1)", [p]);
    const q = await asUser(db, p);
    expect(await sqlState(save(q, APPLE(1)))).toBe("42501");
    expect(await q("select profile_id from public.push_prefs")).toHaveLength(0);
    expect(await subs()).toHaveLength(0);
  });

  it("MFA gate: an admin at aal1 past mfa_required_from is refused", async () => {
    const admin = await person("admin@kclc.test", { role: "admin", mfaFrom: "2020-01-01" });
    const aal1 = await asUser(db, admin, { aal: "aal1" });
    expect(await sqlState(save(aal1, APPLE(1)))).toBe("42501");
    expect(await sqlState(aal1(SET_PREF, ["updates", false]))).toBe("42501");
    expect(await sqlState(aal1(TOUCH, [APPLE(1)]))).toBe("42501");
    expect(await sqlState(aal1(FORGET, [APPLE(1), P256(), AUTH()]))).toBe("42501");
    expect(await sqlState(aal1("select portal.my_badge_count()"))).toBe("42501");
    const aal2 = await asUser(db, admin, { aal: "aal2" });
    await save(aal2, APPLE(1));
    expect(await aal1("select id from public.push_subscriptions")).toHaveLength(0);
    expect(await aal2("select id from public.push_subscriptions")).toHaveLength(1);
  });

  it("guard: MFA gate: after an aal2 set_push_pref, an aal1 select from push_prefs returns 0 rows", async () => {
    const admin = await person("admin@kclc.test", { role: "admin", mfaFrom: "2020-01-01" });
    await (await asUser(db, admin, { aal: "aal2" }))(SET_PREF, ["updates", false]);
    expect(await (await asUser(db, admin, { aal: "aal2" }))("select profile_id from public.push_prefs")).toHaveLength(1);
    expect(await (await asUser(db, admin, { aal: "aal1" }))("select profile_id from public.push_prefs")).toHaveLength(0);
  });

  it("the table checks hold even for the service role (23514)", async () => {
    const a = await person("a@kclc.test");
    const s = await asService(db);
    const insert =
      "insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, device_label) values ($1, $2, $3, $4, $5)";
    expect(await sqlState(s(insert, [a, "https://example.com/x", P256(), AUTH(), "Mac"]))).toBe("23514");
    expect(await sqlState(s(insert, [a, APPLE(1), "short", AUTH(), "Mac"]))).toBe("23514");
    expect(await sqlState(s(insert, [a, APPLE(1), P256(), "a+b".repeat(8), "Mac"]))).toBe("23514");
    expect(await sqlState(s(insert, [a, APPLE(1), P256(), AUTH(), "Linux"]))).toBe("23514");
    await s(insert, [a, APPLE(1), P256(), AUTH(), "Mac"]);
    expect(await subs()).toHaveLength(1);
  });
});

describe("push_prefs RLS", () => {
  it("push_prefs: own row only; a person can't set someone else's", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const qa = await asUser(db, a);
    const qb = await asUser(db, b);
    await qa(SET_PREF, ["updates", false]);
    expect(await qb("select profile_id from public.push_prefs")).toHaveLength(0);
    expect(
      await sqlState(qb("insert into public.push_prefs (profile_id, updates) values ($1, true)", [a])),
    ).toBe("42501");
    await qb("update public.push_prefs set updates = true where profile_id = $1", [a]);
    const { rows } = await db.query<{ updates: boolean }>("select updates from public.push_prefs where profile_id = $1", [a]);
    expect(rows).toEqual([{ updates: false }]);
    expect(await qa<{ profile_id: string }>("select profile_id from public.push_prefs")).toEqual([{ profile_id: a }]);
  });
});

describe("set_push_pref", () => {
  type Prefs = Record<string, boolean>;
  const PREFS =
    "select updates, forum_replies, event_decisions, plan_reviews, admin_signups, birthdays from public.push_prefs where profile_id = $1";

  it("runs the exact insert ... on conflict (profile_id) do update statement as a staff member: creates the row, then flips forum_replies without touching the other columns", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    // The statement the RPC runs for one category, run directly under the caller's grants and RLS.
    await qa(
      `insert into public.push_prefs (profile_id, birthdays) values ((select auth.uid()), true)
       on conflict (profile_id) do update set birthdays = excluded.birthdays`,
    );
    await qa(SET_PREF, ["forum_replies", false]);
    const rows = (await db.query<Prefs>(PREFS, [a])).rows;
    expect(rows).toEqual([
      {
        updates: true,
        forum_replies: false,
        event_decisions: true,
        plan_reviews: true,
        admin_signups: true,
        birthdays: true,
      },
    ]);
    await qa(SET_PREF, ["forum_replies", true]);
    expect((await db.query<Prefs>(PREFS, [a])).rows[0]).toMatchObject({ forum_replies: true, birthdays: true });
    for (const category of ["updates", "event_decisions", "plan_reviews", "admin_signups", "birthdays"]) {
      await qa(SET_PREF, [category, false]);
    }
    expect(Object.values((await db.query<Prefs>(PREFS, [a])).rows[0])).toEqual([false, true, false, false, false, false]);
  });

  it("a direct PostgREST-style upsert of push_prefs as authenticated fails with 42501", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    // PostgREST's upsert sets every column it sends, profile_id included, and
    // profile_id has no update grant. This is why set_push_pref exists.
    expect(
      await sqlState(
        qa(
          `insert into public.push_prefs (profile_id, updates) values ((select auth.uid()), false)
           on conflict (profile_id) do update set profile_id = excluded.profile_id, updates = excluded.updates`,
        ),
      ),
    ).toBe("42501");
  });

  it("refuses test with 22023 and pending people with 42501", async () => {
    const a = await person("a@kclc.test");
    const p = await person("p@kclc.test", { status: "pending" });
    expect(await sqlState((await asUser(db, a))(SET_PREF, ["test", false]))).toBe("22023");
    expect(await sqlState((await asUser(db, p))(SET_PREF, ["updates", false]))).toBe("42501");
    expect((await db.query("select * from public.push_prefs")).rows).toHaveLength(0);
  });

  it("stamps updated_at with the database clock", async () => {
    const a = await person("a@kclc.test");
    await db.query("insert into public.push_prefs (profile_id, updated_at) values ($1, '2000-01-01')", [a]);
    await (await asUser(db, a))(SET_PREF, ["updates", false]);
    const { rows } = await db.query<{ recent: boolean }>(
      "select updated_at > now() - interval '1 minute' as recent from public.push_prefs",
    );
    expect(rows).toEqual([{ recent: true }]);
  });
});

describe("touch_push_subscription", () => {
  it("returns true for the caller's own endpoint and false for another person's or an unknown one", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const qa = await asUser(db, a);
    const qb = await asUser(db, b);
    await save(qa, APPLE("a"));
    await db.query("update public.push_subscriptions set last_seen_at = now() - interval '5 days'");
    expect(await qa(TOUCH, [APPLE("a")])).toEqual([{ owned: true }]);
    const { rows } = await db.query<{ recent: boolean }>(
      "select last_seen_at > now() - interval '1 minute' as recent from public.push_subscriptions",
    );
    expect(rows).toEqual([{ recent: true }]);
    expect(await qb(TOUCH, [APPLE("a")])).toEqual([{ owned: false }]);
    expect(await qa(TOUCH, [APPLE("nobody")])).toEqual([{ owned: false }]);
  });
});

describe("forget_push_endpoint", () => {
  async function twoPeople() {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    const qa = await asUser(db, a);
    const qb = await asUser(db, b);
    await save(qa, APPLE("shared"), P256("K"), AUTH("k"));
    await save(qa, APPLE("a-other"), P256("K"), AUTH("k"));
    await save(qb, APPLE("b-own"), P256("B"), AUTH("b"));
    return { a, b, qa, qb };
  }

  it("a second person with wrong keys changes nothing", async () => {
    const { qb } = await twoPeople();
    const before = await subs();
    await qb(FORGET, [APPLE("shared"), P256("X"), AUTH("k")]);
    await qb(FORGET, [APPLE("shared"), P256("K"), AUTH("x")]);
    await qb(FORGET, [APPLE("shared"), null, null]);
    expect(await subs()).toEqual(before);
  });

  it("with matching keys it deletes the first person's row and no other row", async () => {
    const { a, b, qb } = await twoPeople();
    await qb(FORGET, [APPLE("shared"), P256("K"), AUTH("k")]);
    expect((await subsOf(a)).map((s) => s.endpoint)).toEqual([APPLE("a-other")]);
    expect(await subsOf(b)).toHaveLength(1);
  });

  it("the caller's own row goes with any keys", async () => {
    const { a, qa } = await twoPeople();
    await qa(FORGET, [APPLE("shared"), "nope", "nope"]);
    expect((await subsOf(a)).map((s) => s.endpoint)).toEqual([APPLE("a-other")]);
    expect(await subs()).toHaveLength(2);
  });

  it("an unknown endpoint is a no-op and returns the same as a hit", async () => {
    const { qa } = await twoPeople();
    const miss = await qa(FORGET, [APPLE("unknown"), P256("K"), AUTH("k")]);
    expect(await subs()).toHaveLength(3);
    const hit = await qa(FORGET, [APPLE("shared"), P256("K"), AUTH("k")]);
    expect(await subs()).toHaveLength(2);
    expect(miss).toEqual(hit);
  });
});

describe("save_push_subscription takeover", () => {
  it("another person's endpoint with wrong keys returns null without raising and leaves their row alone", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await save(await asUser(db, a), APPLE("shared"), P256("K"), AUTH("k"));
    const before = await subs();
    const qb = await asUser(db, b);
    expect(await save(qb, APPLE("shared"), P256("X"), AUTH("k"))).toBeNull();
    expect(await save(qb, APPLE("shared"), P256("K"), AUTH("x"))).toBeNull();
    expect(await subs()).toEqual(before);
  });

  it("with matching keys the row moves to the caller", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await save(await asUser(db, a), APPLE("shared"), P256("K"), AUTH("k"));
    await save(await asUser(db, b), APPLE("shared"), P256("K"), AUTH("k"), "Mac");
    expect(await subs()).toEqual([{ profile_id: b, endpoint: APPLE("shared"), p256dh: P256("K"), auth: AUTH("k") }]);
  });
});

describe("save_push_subscription takeover", () => {
  it("at 10 devices, someone else's endpoint gets the same 23514 as a free one, and their row stays", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await save(await asUser(db, a), APPLE("shared"), P256("K"), AUTH("k"));
    const qb = await asUser(db, b);
    for (let i = 0; i < 10; i++) await save(qb, APPLE(`b-${i}`));
    const before = await subs();
    expect(await sqlState(save(qb, APPLE("free")))).toBe("23514");
    expect(await sqlState(save(qb, APPLE("shared"), P256("X"), AUTH("x")))).toBe("23514");
    expect(await sqlState(save(qb, APPLE("shared"), P256("K"), AUTH("k")))).toBe("23514");
    expect(await subs()).toEqual(before);
  });

  it("under the cap, someone else's endpoint with wrong keys still returns null and changes nothing", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await save(await asUser(db, a), APPLE("shared"), P256("K"), AUTH("k"));
    const qb = await asUser(db, b);
    for (let i = 0; i < 9; i++) await save(qb, APPLE(`b-${i}`));
    const before = await subs();
    expect(await save(qb, APPLE("shared"), P256("X"), AUTH("x"))).toBeNull();
    expect(await subs()).toEqual(before);
  });
});

describe("record_auth_attempt as redefined here", () => {
  // This migration redefines the function: every action's hourly limit must survive it.
  const LIMITS: Record<string, number> = {
    signup: 20, signin: 10, signin_ip: 30, magic_link: 5, reset: 5, contact: 5, subscribe: 5, push_save: 10,
  };
  const KEY = "c".repeat(64);

  it("keeps every action's hourly limit, push_save at 10", async () => {
    const qs = await asService(db);
    const attempt = async (action: string) =>
      (await qs<{ allowed: boolean }>("select portal.record_auth_attempt($1, $2) as allowed", [action, KEY]))[0].allowed;
    for (const [action, limit] of Object.entries(LIMITS)) {
      for (let i = 0; i < limit; i += 1) expect(await attempt(action), `${action} #${i + 1}`).toBe(true);
      expect(await attempt(action), `${action} past ${limit}`).toBe(false);
    }
    expect(await sqlState(attempt("unknown"))).toBe("22023");
  });

  it("names exactly these actions in its limit table and the log's check", async () => {
    const { rows } = await db.query<{ src: string }>(
      `select p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'portal' and p.proname = 'record_auth_attempt'`,
    );
    const named = [...rows[0].src.matchAll(/when '([a-z_]+)' then (\d+)/g)].map((m) => [m[1], Number(m[2])]);
    expect(Object.fromEntries(named)).toEqual(LIMITS);
    const check = await db.query<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'auth_attempt_log_action_check'",
    );
    for (const action of Object.keys(LIMITS)) expect(check.rows[0].def).toContain(`'${action}'`);
  });
});

describe("save_push_subscription", () => {
  it("saves an Apple, an FCM, a Mozilla and a WNS endpoint", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    const endpoints = [
      "https://web.push.apple.com/QGuQyavXutnMbcZ2JjL0yq",
      "https://fcm.googleapis.com/fcm/send/dQ9x:APA91bH",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAAABk",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB",
    ];
    for (const endpoint of endpoints) {
      expect(await save(qa, endpoint)).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect((await subsOf(a)).map((s) => s.endpoint).sort()).toEqual([...endpoints].sort());
  });

  it('refuses http://, https://example.com/, https://fcm.googleapis.com.evil.com/x, a 1,001-character endpoint, a short p256dh and an auth with "+" with 22023', async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    const long = APPLE("") + "x".repeat(1001 - APPLE("").length);
    expect(long).toHaveLength(1001);
    const bad: [string, string, string][] = [
      ["http://web.push.apple.com/x", P256(), AUTH()],
      ["https://example.com/", P256(), AUTH()],
      ["https://fcm.googleapis.com.evil.com/x", P256(), AUTH()],
      [long, P256(), AUTH()],
      [APPLE(1), "A".repeat(79), AUTH()],
      [APPLE(1), P256(), "abc+defghijklmnopqrs"],
    ];
    for (const [endpoint, p256, auth] of bad) {
      expect(await sqlState(save(qa, endpoint, p256, auth))).toBe("22023");
    }
    expect(await sqlState(qa(SAVE, [null, P256(), AUTH(), "Mac"]))).toBe("22023");
    expect(await subs()).toHaveLength(0);
  });

  it("guard: refuses an explicit port, user info, a look-alike Apple host and an upper-case scheme with 22023", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    for (const endpoint of [
      "https://fcm.googleapis.com:443/x",
      "https://u@fcm.googleapis.com/x",
      "https://web.push.apple.com.evil.com/x",
      "HTTPS://fcm.googleapis.com/x",
    ]) {
      expect(await sqlState(save(qa, endpoint)), endpoint).toBe("22023");
    }
    expect(await subs()).toHaveLength(0);
  });

  it("re-saving with new keys resets failure_count and last_failure_at; the same keys keep them", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    await save(qa, APPLE(1), P256("K"), AUTH("k"));
    const FAILS = "select failure_count, last_failure_at is not null as failed from public.push_subscriptions";
    const fail = () =>
      db.query("update public.push_subscriptions set failure_count = 3, last_failure_at = now()");
    await fail();
    await save(qa, APPLE(1), P256("K"), AUTH("k"));
    expect((await db.query(FAILS)).rows).toEqual([{ failure_count: 3, failed: true }]);
    await save(qa, APPLE(1), P256("N"), AUTH("k"));
    expect((await db.query(FAILS)).rows).toEqual([{ failure_count: 0, failed: false }]);
    await fail();
    await save(qa, APPLE(1), P256("N"), AUTH("n"));
    expect((await db.query(FAILS)).rows).toEqual([{ failure_count: 0, failed: false }]);
  });

  it("refuses a device label outside the list with 22023", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    expect(await sqlState(save(qa, APPLE(1), P256(), AUTH(), "Linux"))).toBe("22023");
    expect(await sqlState(save(qa, APPLE(1), P256(), AUTH(), "iphone"))).toBe("22023");
    for (const label of ["iPhone", "iPad", "Android", "Mac", "Windows", "Other"]) {
      await save(qa, APPLE(label), P256(), AUTH(), label);
    }
    expect(await subsOf(a)).toHaveLength(6);
  });

  it("the same endpoint saved by a second person removes the first person's row", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await save(await asUser(db, a), APPLE("shared"));
    await save(await asUser(db, a), APPLE("a-only"));
    await save(await asUser(db, b), APPLE("shared"));
    expect((await subsOf(a)).map((s) => s.endpoint)).toEqual([APPLE("a-only")]);
    expect((await subsOf(b)).map((s) => s.endpoint)).toEqual([APPLE("shared")]);
  });

  it("saving the same endpoint twice keeps one row and refreshes the keys", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    const first = await save(qa, APPLE(1), P256("K"), AUTH("k"));
    const second = await save(qa, APPLE(1), P256("N"), AUTH("n"), "Mac");
    expect(second).toBe(first);
    const { rows } = await db.query<{ p256dh: string; auth: string; device_label: string }>(
      "select p256dh, auth, device_label from public.push_subscriptions",
    );
    expect(rows).toEqual([{ p256dh: P256("N"), auth: AUTH("n"), device_label: "Mac" }]);
  });

  it("an 11th device raises 23514; re-saving one of the ten is fine", async () => {
    const a = await person("a@kclc.test");
    const qa = await asUser(db, a);
    for (let i = 0; i < 10; i++) await save(qa, APPLE(i));
    expect(await sqlState(save(qa, APPLE(10)))).toBe("23514");
    await save(qa, APPLE(3), P256("Z"));
    expect(await subsOf(a)).toHaveLength(10);
  });
});

describe("push_pref_on", () => {
  it("push_pref_on is true for updates and false for birthdays with no row, and follows the row when present", async () => {
    const a = await person("a@kclc.test");
    const s = await asService(db);
    const on = async (category: string) =>
      (await s<{ on: boolean }>("select portal.push_pref_on($1, $2::public.push_category) as on", [a, category]))[0].on;
    expect(await on("updates")).toBe(true);
    expect(await on("forum_replies")).toBe(true);
    expect(await on("admin_signups")).toBe(true);
    expect(await on("birthdays")).toBe(false);
    expect(await on("test")).toBe(true);
    const qa = await asUser(db, a);
    await qa(SET_PREF, ["updates", false]);
    await qa(SET_PREF, ["birthdays", true]);
    expect(await on("updates")).toBe(false);
    expect(await on("birthdays")).toBe(true);
    expect(await on("plan_reviews")).toBe(true);
    expect(await on("test")).toBe(true);
  });
});

describe("badge", () => {
  /** Sets a visit to `ago` before now, bypassing the stamp trigger. */
  async function visit(id: string, section: string, ago: string): Promise<void> {
    await db.exec("alter table public.section_visits disable trigger section_visits_stamp");
    await db.query(
      `insert into public.section_visits (profile_id, section, seen_at) values ($1, $2::portal_section, now() - $3::interval)
       on conflict (profile_id, section) do update set seen_at = excluded.seen_at`,
      [id, section, ago],
    );
    await db.exec("alter table public.section_visits enable trigger section_visits_stamp");
  }
  async function visitAll(id: string, ago: string): Promise<void> {
    for (const s of ["updates", "calendar", "forum"]) await visit(id, s, ago);
  }
  async function post(author: string | null, ago = "0 seconds"): Promise<void> {
    await db.query(
      "insert into public.posts (author_id, title, body, created_at) values ($1, 'Post', '', now() - $2::interval)",
      [author, ago],
    );
  }
  async function event(
    by: string | null,
    opts: { ago?: string; status?: string; visibility?: string } = {},
  ): Promise<void> {
    await db.query(
      `insert into public.events (title, starts_at, ends_at, status, visibility, created_by, owner_id, created_at)
       values ('Event', now() + interval '1 day', now() + interval '1 day 1 hour', $2::event_status,
               $3::event_visibility, $1, $1, now() - $4::interval)`,
      [by, opts.status ?? "confirmed", opts.visibility ?? "staff", opts.ago ?? "0 seconds"],
    );
  }
  async function thread(author: string | null, opts: { ago?: string; removed?: boolean } = {}): Promise<void> {
    await db.query(
      `insert into public.forum_threads (category, title, body, author_id, created_at, removed_at)
       values ('general', 'Thread', 'Body', $1, now() - $2::interval, case when $3 then now() end)`,
      [author, opts.ago ?? "0 seconds", opts.removed ?? false],
    );
  }
  async function badges(ids: string[]): Promise<Record<string, number>> {
    const rows = await (await asService(db))<{ profile_id: string; badge: number }>(
      "select profile_id, badge from portal.badge_counts($1::uuid[])",
      [ids],
    );
    return Object.fromEntries(rows.map((r) => [r.profile_id, r.badge]));
  }
  const myBadge = async (id: string) =>
    (await (await asUser(db, id))<{ n: number }>("select portal.my_badge_count() as n"))[0].n;

  it("badge_counts counts posts, events and threads created after each visit by someone else", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await visitAll(a, "1 hour");
    await post(b);
    await post(b, "2 hours");
    await post(a);
    await event(b);
    await event(b, { ago: "2 hours" });
    await event(a);
    await thread(b);
    await thread(b, { ago: "2 hours" });
    await thread(a);
    expect(await badges([a])).toEqual({ [a]: 3 });
    expect(await myBadge(a)).toBe(3);
  });

  it("declined events and removed threads aren't counted; null authors are", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await visitAll(a, "1 hour");
    await event(b, { status: "declined" });
    await event(b, { status: "proposed" });
    await thread(b, { removed: true });
    await post(null);
    await event(null);
    await thread(null);
    expect(await badges([a])).toEqual({ [a]: 4 });
  });

  it("a staff member's count leaves out leadership events; a leadership member's includes them", async () => {
    const staff = await person("s@kclc.test");
    const lead = await person("l@kclc.test", { role: "leadership" });
    const other = await person("o@kclc.test", { role: "admin" });
    await visitAll(staff, "1 hour");
    await visitAll(lead, "1 hour");
    await event(other, { visibility: "leadership" });
    await event(other, { visibility: "staff" });
    expect(await badges([staff, lead])).toEqual({ [staff]: 1, [lead]: 2 });
  });

  it("with no visit rows it looks back 14 days", async () => {
    const a = await person("a@kclc.test");
    const b = await person("b@kclc.test");
    await post(b, "13 days");
    await post(b, "15 days");
    await thread(b, { ago: "13 days" });
    await thread(b, { ago: "15 days" });
    expect(await badges([a])).toEqual({ [a]: 2 });
  });

  it("non-approved and unknown ids return 0", async () => {
    const b = await person("b@kclc.test");
    const p = await person("p@kclc.test", { status: "pending" });
    const s = await person("x@kclc.test", { status: "suspended" });
    await post(b);
    const unknown = "00000000-0000-0000-0000-000000000001";
    expect(await badges([p, s, unknown])).toEqual({ [p]: 0, [s]: 0, [unknown]: 0 });
  });

  // The filters below are copied from newItems() in src/lib/portal/seen/load.ts
  // (SOURCES, the null-author `or`, `status <> declined`, `removed_at is null`),
  // with seenSince()'s 14-day fallback. src/lib/portal/seen/load.test.ts pins
  // newItems to exactly these filters, so a change on either side fails a test.
  async function invokerCount(id: string): Promise<number> {
    const q = await asUser(db, id);
    const since = (section: string) =>
      `coalesce((select seen_at from public.section_visits where profile_id = (select auth.uid()) and section = '${section}'),
                now() - interval '14 days')`;
    const notMine = (col: string) => `(${col} is null or ${col} <> (select auth.uid()))`;
    const [row] = await q<{ n: number }>(
      `select
         (select count(*) from public.posts where created_at > ${since("updates")} and ${notMine("author_id")})
       + (select count(*) from public.events where created_at > ${since("calendar")} and ${notMine("created_by")}
            and status <> 'declined')
       + (select count(*) from public.forum_threads where created_at > ${since("forum")} and ${notMine("author_id")}
            and removed_at is null) as n`,
    );
    return Number(row.n);
  }

  it("parity: for a staff and a leadership fixture, my_badge_count equals the sum of the three invoker-RLS counts that loadUnread's filters produce", async () => {
    const staff = await person("s@kclc.test");
    const lead = await person("l@kclc.test", { role: "leadership" });
    const admin = await person("ad@kclc.test", { role: "admin" });
    await visit(staff, "updates", "3 hours");
    await visit(staff, "forum", "30 minutes");
    await visit(lead, "calendar", "2 hours");
    await post(admin, "1 hour");
    await post(staff, "1 hour");
    await post(null, "20 days");
    await post(lead, "10 days");
    await event(admin, { visibility: "leadership", ago: "1 hour" });
    await event(admin, { visibility: "staff", ago: "1 hour" });
    await event(admin, { status: "declined", ago: "1 hour" });
    await event(null, { visibility: "public", ago: "5 days" });
    await event(lead, { ago: "1 hour" });
    await thread(admin, { ago: "1 hour" });
    await thread(admin, { ago: "10 minutes" });
    await thread(admin, { ago: "10 minutes", removed: true });
    await thread(staff, { ago: "10 minutes" });
    for (const id of [staff, lead]) {
      const expected = await invokerCount(id);
      expect(expected).toBeGreaterThan(0);
      expect(await myBadge(id)).toBe(expected);
    }
    expect(await myBadge(staff)).not.toBe(await myBadge(lead));
  });

  it("my_badge_count refuses pending people with 42501", async () => {
    const p = await person("p@kclc.test", { status: "pending" });
    expect(await sqlState((await asUser(db, p))("select portal.my_badge_count()"))).toBe("42501");
  });

  it("authenticated can't execute badge_counts", async () => {
    const a = await person("a@kclc.test");
    expect(
      await sqlState((await asUser(db, a))("select * from portal.badge_counts(array[(select auth.uid())])")),
    ).toBe("42501");
    expect(
      await sqlState((await asUser(db, a))("select portal.push_pref_on((select auth.uid()), 'updates')")),
    ).toBe("42501");
  });
});

describe("status trigger", () => {
  it("suspending through offboard_person deletes the person's subscriptions; declining does too; other people's stay", async () => {
    const admin = await person("admin@kclc.test", { role: "super_admin" });
    const leaver = await person("leaver@kclc.test");
    const decliner = await person("decliner@kclc.test");
    const stayer = await person("stayer@kclc.test");
    await save(await asUser(db, leaver), APPLE("leaver-1"));
    await save(await asUser(db, leaver), APPLE("leaver-2"));
    await save(await asUser(db, decliner), APPLE("decliner"));
    await save(await asUser(db, stayer), APPLE("stayer"));
    await (await asUser(db, admin, { aal: "aal2" }))("select portal.offboard_person($1, null)", [leaver]);
    expect(await subsOf(leaver)).toHaveLength(0);
    await db.query("update public.profiles set status = 'declined' where id = $1", [decliner]);
    expect(await subsOf(decliner)).toHaveLength(0);
    expect((await subs()).map((s) => s.profile_id)).toEqual([stayer]);
    // A status write that doesn't suspend or decline leaves subscriptions alone.
    await db.query("update public.profiles set status = 'approved' where id = $1", [stayer]);
    expect(await subsOf(stayer)).toHaveLength(1);
  });
});

describe("catalog grants", () => {
  const PERSON_RPCS = [
    "forget_push_endpoint",
    "my_badge_count",
    "save_push_subscription",
    "set_push_pref",
    "touch_push_subscription",
  ];
  // Task 3 adds queue_test_push, the sixth person RPC; its exact six-name check lives there.
  const LATER_PERSON_RPCS = ["queue_test_push"];

  async function catalog() {
    const { rows } = await db.query<{ proname: string; authed: boolean; anon: boolean; service: boolean }>(
      `select p.proname,
              has_function_privilege('authenticated', p.oid, 'execute') as authed,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('service_role', p.oid, 'execute') as service
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'portal' and p.proname ~ '(push|badge)'
        order by p.proname`,
    );
    return rows;
  }

  it("authenticated executes only the five person RPCs; anon executes none", async () => {
    const rows = await catalog();
    const names = rows.map((r) => r.proname);
    for (const name of [...PERSON_RPCS, "badge_counts", "push_pref_on", "drop_push_on_status_change"]) {
      expect(names).toContain(name);
    }
    expect(rows.filter((r) => r.anon)).toEqual([]);
    for (const name of PERSON_RPCS) {
      expect(rows.find((r) => r.proname === name)?.authed).toBe(true);
    }
    const others = rows.filter((r) => !PERSON_RPCS.includes(r.proname) && !LATER_PERSON_RPCS.includes(r.proname));
    expect(others.length).toBeGreaterThan(0);
    expect(others.filter((r) => r.authed).map((r) => r.proname)).toEqual([]);
  });

  it("service_role executes badge_counts and push_pref_on; trigger functions have no execute grant", async () => {
    const rows = await catalog();
    const by = (name: string) => rows.find((r) => r.proname === name);
    expect(by("badge_counts")?.service).toBe(true);
    expect(by("push_pref_on")?.service).toBe(true);
    const triggers = (
      await db.query<{ proname: string }>(
        `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'portal' and p.proname ~ '(push|badge)' and p.prorettype = 'trigger'::regtype`,
      )
    ).rows.map((r) => r.proname);
    // Task 3 adds the push_on_* source triggers; they are held to the same rule here.
    expect(triggers).toEqual(expect.arrayContaining(["drop_push_on_status_change", "stamp_push_prefs"]));
    for (const name of triggers) {
      expect(by(name)).toMatchObject({ authed: false, anon: false, service: false });
    }
  });

  it("service_role has select, insert, update and delete on both tables", async () => {
    for (const table of ["public.push_subscriptions", "public.push_prefs"]) {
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
