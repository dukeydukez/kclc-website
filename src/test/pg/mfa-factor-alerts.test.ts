import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applyMigrationsFrom, asAnon, asService, asUser, createTestDb, defaultSessionId } from "./db";

// Authenticator alerts (security re-review N1) and the session-bound attempt
// forgiveness (N2), against 20261226000100_portal_mfa_factor_alerts.sql.
// PGlite has no Auth: a test plays Auth by inserting auth.audit_log_entries
// rows shaped like the ones Auth writes in the same transaction as each change.

const MIGRATION = "20261226000100";
const FAR = "2999-01-01";
const OTHER_SESSION = "00000000-0000-4000-8000-000000000099";
const GRANT = "select portal.grant_sensitive_unlock($1, $2, $3, $4) as id";
const BEGIN = "select portal.begin_sensitive_unlock_attempt($1) as v";

let db: PGlite;

afterEach(async () => {
  await db?.close();
});

async function person(email: string, role = "staff", name = email.split("@")[0]): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: name })],
  );
  await db.query(
    "update public.profiles set status = 'approved', church_role = $2::church_role, mfa_required_from = $3::date where id = $1",
    [rows[0].id, role, role === "staff" ? null : FAR],
  );
  return rows[0].id;
}

async function factor(userId: string, opts: { status?: string; hoursAgo?: number; type?: string } = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.mfa_factors (user_id, factor_type, status, created_at)
     values ($1, $2, $3, now() - make_interval(hours => $4)) returning id`,
    [userId, opts.type ?? "totp", opts.status ?? "unverified", opts.hoursAgo ?? 0],
  );
  return rows[0].id;
}

/** One Auth audit row, the way Supabase Auth writes it. */
async function audit(action: string, actor: string | null, traits: Record<string, unknown>): Promise<void> {
  await db.query("insert into auth.audit_log_entries (payload) values ($1::json)", [
    JSON.stringify({ action, actor_id: actor, actor_username: "someone@kclc.test", log_type: "user", traits }),
  ]);
}

type LedgerRow = { user_id: string; enrolled_at: string | null; first_verified_at: string | null; unenrolled_at: string | null; source: string };

async function ledger(factorId: string): Promise<LedgerRow | undefined> {
  const { rows } = await db.query<LedgerRow>(
    "select user_id, enrolled_at, first_verified_at, unenrolled_at, source from portal.mfa_factor_ledger where factor_id = $1",
    [factorId],
  );
  return rows[0];
}

type OutboxRow = { profile_id: string; event: string; factor_type: string | null; status: string; attempts: number };

async function outbox(): Promise<OutboxRow[]> {
  const { rows } = await db.query<OutboxRow>(
    "select profile_id, event, factor_type, status, attempts from portal.security_alert_outbox order by created_at, event",
  );
  return rows;
}

async function auditActions(): Promise<string[]> {
  const { rows } = await db.query<{ action: string }>("select action from public.audit_log where action like 'mfa.%' order by id");
  return rows.map((r) => r.action);
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

/** Enrols and verifies a factor through the audit trail, `hoursAgo` hours back. */
async function verifiedFactor(userId: string, hoursAgo = 0): Promise<string> {
  const id = await factor(userId, { hoursAgo });
  await audit("factor_in_progress", userId, { factor_id: id, factor_type: "totp" });
  await audit("verification_attempted", userId, { factor_id: id, factor_type: "totp", challenge_id: crypto.randomUUID() });
  await db.query("update auth.mfa_factors set status = 'verified' where id = $1", [id]);
  if (hoursAgo > 0) {
    await db.query("update portal.mfa_factor_ledger set first_verified_at = now() - make_interval(hours => $2) where factor_id = $1", [id, hoursAgo]);
  }
  return id;
}

describe("the audit-log trigger keeps a verified-at ledger and queues alerts", () => {
  beforeEach(async () => {
    db = await createTestDb();
  });

  it("an enrolment writes a ledger row with no verified time and queues nothing", async () => {
    const me = await person("team@kclc.test");
    const id = await factor(me);
    await audit("factor_in_progress", me, { factor_id: id, factor_type: "totp" });
    expect(await ledger(id)).toMatchObject({ user_id: me, first_verified_at: null, unenrolled_at: null, source: "audit" });
    expect(await outbox()).toEqual([]);
  });

  it("the first successful verify stamps the time once and queues one alert", async () => {
    const me = await person("team@kclc.test");
    const id = await factor(me, { hoursAgo: 48 });
    await audit("factor_in_progress", me, { factor_id: id, factor_type: "totp" });
    await audit("verification_attempted", me, { factor_id: id, factor_type: "totp" });
    const first = (await ledger(id))?.first_verified_at;
    expect(first).not.toBeNull();
    const { rows } = await db.query<{ recent: boolean }>("select $1::timestamptz > now() - interval '1 minute' as recent", [first]);
    expect(rows[0].recent).toBe(true);

    await db.query("update portal.mfa_factor_ledger set first_verified_at = first_verified_at - interval '2 days' where factor_id = $1", [id]);
    await audit("verification_attempted", me, { factor_id: id, factor_type: "totp" });
    const again = await db.query<{ old: boolean }>(
      "select first_verified_at < now() - interval '1 day' as old from portal.mfa_factor_ledger where factor_id = $1",
      [id],
    );
    expect(again.rows[0].old).toBe(true);
    expect(await outbox()).toEqual([{ profile_id: me, event: "factor_added", factor_type: "totp", status: "queued", attempts: 0 }]);
    expect(await auditActions()).toEqual(["mfa.factor_added"]);
  });

  it("a verify with no enrolment row still lands in the ledger, owned by the factor's user", async () => {
    const me = await person("team@kclc.test");
    const id = await factor(me);
    await audit("verification_attempted", null, { factor_id: id, factor_type: "totp" });
    expect(await ledger(id)).toMatchObject({ user_id: me, source: "audit" });
    expect((await outbox()).map((r) => r.event)).toEqual(["factor_added"]);
  });

  it("removing a verified factor stamps it and queues a removal alert; an unverified one is quiet", async () => {
    const me = await person("team@kclc.test");
    const kept = await verifiedFactor(me, 30);
    const loose = await factor(me);
    await audit("factor_in_progress", me, { factor_id: loose, factor_type: "totp" });

    await audit("factor_unenrolled", me, { factor_id: loose, factor_status: "unverified" });
    expect((await outbox()).map((r) => r.event)).toEqual(["factor_added"]);

    await audit("factor_unenrolled", me, { factor_id: kept, factor_status: "verified" });
    expect((await ledger(kept))?.unenrolled_at).not.toBeNull();
    expect((await outbox()).map((r) => r.event)).toEqual(["factor_added", "factor_removed"]);
    expect(await auditActions()).toEqual(["mfa.factor_added", "mfa.factor_removed"]);

    // A repeat audit row doesn't queue a second alert.
    await audit("factor_unenrolled", me, { factor_id: kept, factor_status: "verified" });
    expect(await outbox()).toHaveLength(2);
  });

  it("an admin delete (factor_deleted) alerts the factor's owner, not the admin", async () => {
    const me = await person("team@kclc.test");
    const boss = await person("super@kclc.test", "super_admin");
    const id = await verifiedFactor(me, 30);
    await audit("factor_deleted", boss, { factor_id: id });
    const removal = (await outbox()).find((r) => r.event === "factor_removed");
    expect(removal?.profile_id).toBe(me);
  });

  it("a verified factor removed before the ledger knew it still alerts its owner", async () => {
    const me = await person("team@kclc.test");
    const id = await factor(me, { status: "verified" });
    await audit("factor_unenrolled", me, { factor_id: id, factor_status: "verified" });
    expect(await outbox()).toMatchObject([{ profile_id: me, event: "factor_removed" }]);
  });

  it("ignores other Auth events and rows without a factor id", async () => {
    const me = await person("team@kclc.test");
    await audit("login", me, { provider: "email" });
    await audit("token_refreshed", me, {});
    await audit("verification_attempted", me, {});
    await audit("verification_attempted", me, { factor_id: "not-a-uuid" });
    const { rows } = await db.query("select 1 from portal.mfa_factor_ledger");
    expect(rows).toHaveLength(0);
    expect(await outbox()).toEqual([]);
  });

  it("never blocks Auth: a fault is swallowed and recorded for super admins", async () => {
    const me = await person("team@kclc.test");
    const id = await factor(me);
    await db.query("alter table portal.mfa_factor_ledger rename to mfa_factor_ledger_away");
    try {
      await expect(audit("verification_attempted", me, { factor_id: id, factor_type: "totp" })).resolves.toBeUndefined();
    } finally {
      await db.query("alter table portal.mfa_factor_ledger_away rename to mfa_factor_ledger");
    }
    const { rows: entries } = await db.query("select 1 from auth.audit_log_entries");
    expect(entries).toHaveLength(1);
    expect(await auditActions()).toEqual(["mfa.alert_failed"]);
    expect(await outbox()).toEqual([]);
  });

  it("only the service role can touch the ledger, the outbox and the alert functions", async () => {
    const me = await person("team@kclc.test");
    const user = await asUser(db, me, { aal: "aal2" });
    const anon = await asAnon(db);
    for (const q of [user, anon]) {
      expect(await sqlState(q("select * from portal.mfa_factor_ledger"))).toBe("42501");
      expect(await sqlState(q("select * from portal.security_alert_outbox"))).toBe("42501");
      expect(await sqlState(q("select portal.security_alerts_due()"))).toBe("42501");
      expect(await sqlState(q("select * from portal.claim_security_alerts(10)"))).toBe("42501");
      expect(await sqlState(q("select portal.reconcile_mfa_factor_ledger()"))).toBe("42501");
      expect(await sqlState(q("select portal.prune_security_alerts()"))).toBe("42501");
    }
    const { rows } = await db.query<{ definer: boolean; config: string[] | null }>(
      "select prosecdef as definer, proconfig as config from pg_proc where proname = 'on_auth_mfa_audit'",
    );
    expect(rows[0]).toEqual({ definer: true, config: ['search_path=""'] });
  });
});

describe("sensitive_factor_ready measures 24 hours from the first verification", () => {
  let team: string;
  let folder: string;

  beforeEach(async () => {
    db = await createTestDb();
    team = await person("team@kclc.test");
    const { rows: m } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ('altar-call', 'Altar Call') returning id");
    await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [m[0].id, team]);
    const { rows: fo } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Prayer requests', $1, 'ministry') returning id",
      [m[0].id],
    );
    folder = fo[0].id;
    await db.query("update public.folders set sensitive = true where id = $1", [folder]);
  });

  async function grant(factorId: string, session = defaultSessionId(team)): Promise<string | null> {
    const rows = await (await asService(db))<{ id: string | null }>(GRANT, [team, session, folder, factorId]);
    return rows[0].id;
  }

  it("refuses a factor enrolled days ago but verified in the last day (the parked-challenge case)", async () => {
    const id = await factor(team, { hoursAgo: 72 });
    await audit("factor_in_progress", team, { factor_id: id, factor_type: "totp" });
    await audit("verification_attempted", team, { factor_id: id, factor_type: "totp" });
    await db.query("update auth.mfa_factors set status = 'verified' where id = $1", [id]);
    expect(await grant(id)).toBeNull();
  });

  it("grants once the first verification is more than 24 hours old", async () => {
    const id = await verifiedFactor(team, 25);
    expect(await grant(id)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses a verified factor with no ledger row (fails closed)", async () => {
    const id = await factor(team, { status: "verified", hoursAgo: 100 });
    expect(await grant(id)).toBeNull();
  });

  it("removing a verified authenticator restarts the 24 hours for the one left", async () => {
    const kept = await verifiedFactor(team, 30);
    const old = await verifiedFactor(team, 30);
    await audit("factor_unenrolled", team, { factor_id: old, factor_status: "verified" });
    await db.query("delete from auth.mfa_factors where id = $1", [old]);
    expect(await grant(kept)).toBeNull();

    await db.query("update portal.mfa_factor_ledger set unenrolled_at = now() - interval '25 hours' where factor_id = $1", [old]);
    expect(await grant(kept)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("an abandoned, never-verified enrolment doesn't restart the clock", async () => {
    const kept = await verifiedFactor(team, 30);
    const loose = await factor(team);
    await audit("factor_in_progress", team, { factor_id: loose, factor_type: "totp" });
    await audit("factor_unenrolled", team, { factor_id: loose, factor_status: "unverified" });
    await db.query("delete from auth.mfa_factors where id = $1", [loose]);
    expect(await grant(kept)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses a factor the ledger shows as removed", async () => {
    const id = await verifiedFactor(team, 30);
    await db.query("update portal.mfa_factor_ledger set unenrolled_at = now() where factor_id = $1", [id]);
    expect(await grant(id)).toBeNull();
  });
});

describe("backfill: factors verified before the ledger existed", () => {
  it("seeds verified factors as verified now, so they wait a day, and skips unverified ones", async () => {
    db = await createTestDb({ before: MIGRATION });
    const me = await person("team@kclc.test");
    const verified = await factor(me, { status: "verified", hoursAgo: 40 });
    const pending = await factor(me, { status: "unverified", hoursAgo: 40 });
    await applyMigrationsFrom(db, MIGRATION);
    const row = await db.query<{ recent: boolean; enrolled: boolean; source: string }>(
      `select l.first_verified_at > now() - interval '1 minute' as recent, l.enrolled_at = f.created_at as enrolled, l.source
       from portal.mfa_factor_ledger l join auth.mfa_factors f on f.id = l.factor_id where l.factor_id = $1`,
      [verified],
    );
    expect(row.rows[0]).toEqual({ recent: true, enrolled: true, source: "backfill" });
    expect(await ledger(pending)).toBeUndefined();
    expect(await outbox()).toEqual([]);
  });
});

describe("daily reconciliation (layer E)", () => {
  beforeEach(async () => {
    db = await createTestDb();
  });

  it("flags a verified factor with no ledger row: ledger from now, audit_log and a super-admin alert", async () => {
    const me = await person("team@kclc.test");
    const ok = await verifiedFactor(me, 30);
    const stray = await factor(me, { status: "verified", hoursAgo: 100 });
    const svc = await asService(db);
    expect((await svc<{ n: number }>("select portal.reconcile_mfa_factor_ledger() as n"))[0].n).toBe(1);
    expect(await ledger(stray)).toMatchObject({ user_id: me, source: "reconcile" });
    const recent = await db.query<{ recent: boolean }>(
      "select first_verified_at > now() - interval '1 minute' as recent from portal.mfa_factor_ledger where factor_id = $1",
      [stray],
    );
    expect(recent.rows[0].recent).toBe(true);
    expect((await outbox()).map((r) => r.event)).toEqual(["factor_added", "factor_unledgered"]);
    expect(await auditActions()).toEqual(["mfa.factor_added", "mfa.factor_unledgered"]);
    expect((await ledger(ok))?.source).toBe("audit");

    expect((await svc<{ n: number }>("select portal.reconcile_mfa_factor_ledger() as n"))[0].n).toBe(0);
    expect(await outbox()).toHaveLength(2);
  });

  it("also flags a ledger row that was enrolled but never stamped as verified", async () => {
    const me = await person("team@kclc.test");
    const id = await factor(me);
    await audit("factor_in_progress", me, { factor_id: id, factor_type: "totp" });
    await db.query("update auth.mfa_factors set status = 'verified' where id = $1", [id]);
    const svc = await asService(db);
    expect((await svc<{ n: number }>("select portal.reconcile_mfa_factor_ledger() as n"))[0].n).toBe(1);
    expect((await ledger(id))?.first_verified_at).not.toBeNull();
  });

  it("stamps a ledger factor that vanished from Auth as removed, without an alert", async () => {
    const me = await person("team@kclc.test");
    const id = await verifiedFactor(me, 30);
    await db.query("delete from auth.mfa_factors where id = $1", [id]);
    await (await asService(db))("select portal.reconcile_mfa_factor_ledger()");
    expect((await ledger(id))?.unenrolled_at).not.toBeNull();
    expect((await outbox()).map((r) => r.event)).toEqual(["factor_added"]);
  });
});

describe("the alert drain RPCs", () => {
  let me: string;
  let boss: string;

  beforeEach(async () => {
    db = await createTestDb();
    me = await person("team@kclc.test", "staff", "Tia Team");
    boss = await person("super@kclc.test", "super_admin", "Sam Super");
    await person("super2@kclc.test", "super_admin");
    const pending = await person("pending-super@kclc.test", "super_admin");
    await db.query("update public.profiles set status = 'pending' where id = $1", [pending]);
  });

  type Claimed = {
    id: string;
    event: string;
    factor_type: string | null;
    occurred_at: string;
    person_email: string | null;
    person_name: string | null;
    admin_emails: string[];
    person_opens_sensitive: boolean;
  };

  it("nothing due on an empty outbox; claim hands over the person and every other approved super admin", async () => {
    const svc = await asService(db);
    expect((await svc<{ v: boolean }>("select portal.security_alerts_due() as v"))[0].v).toBe(false);
    await verifiedFactor(me);
    expect((await svc<{ v: boolean }>("select portal.security_alerts_due() as v"))[0].v).toBe(true);

    const claimed = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toMatchObject({
      event: "factor_added",
      factor_type: "totp",
      person_email: "team@kclc.test",
      person_name: "Tia Team",
      admin_emails: ["super2@kclc.test", "super@kclc.test"],
    });
    expect(await svc("select * from portal.claim_security_alerts(10)")).toEqual([]);
    expect((await outbox())[0].status).toBe("sending");
  });

  describe("person_opens_sensitive: email 1 mentions sensitive folders only to people who can open one", () => {
    async function sensitiveFolderFor(member: string): Promise<string> {
      const { rows: m } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ('altar-call', 'Altar Call') returning id");
      await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [m[0].id, member]);
      const { rows } = await db.query<{ id: string }>(
        "insert into public.folders (name, ministry_id, visibility) values ('Prayer requests', $1, 'ministry') returning id",
        [m[0].id],
      );
      await db.query("update public.folders set sensitive = true where id = $1", [rows[0].id]);
      return rows[0].id;
    }

    it("is false for plain staff", async () => {
      await verifiedFactor(me);
      const [row] = await (await asService(db))<Claimed>("select * from portal.claim_security_alerts(10)");
      expect(row.person_opens_sensitive).toBe(false);
    });

    it("is true for a super admin", async () => {
      await verifiedFactor(boss);
      const [row] = await (await asService(db))<Claimed>("select * from portal.claim_security_alerts(10)");
      expect(row.person_opens_sensitive).toBe(true);
    });

    it("is true for a member of a ministry that has a sensitive folder, and a ministry without one does not count", async () => {
      const other = await person("other@kclc.test", "staff", "Otto Other");
      const { rows: m } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ('hospitality', 'Hospitality') returning id");
      await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [m[0].id, other]);
      await sensitiveFolderFor(me);
      await verifiedFactor(me);
      await verifiedFactor(other);
      const rows = await (await asService(db))<Claimed>("select * from portal.claim_security_alerts(10)");
      expect(Object.fromEntries(rows.map((r) => [r.person_name, r.person_opens_sensitive]))).toEqual({ "Tia Team": true, "Otto Other": false });
    });

    it("is false for a member who is not approved, even in a ministry with a sensitive folder", async () => {
      await sensitiveFolderFor(me);
      await db.query("update public.profiles set status = 'pending' where id = $1", [me]);
      await verifiedFactor(me);
      const [row] = await (await asService(db))<Claimed>("select * from portal.claim_security_alerts(10)");
      expect(row.person_opens_sensitive).toBe(false);
    });

    it("is frozen when the alert is queued, so a retry matches", async () => {
      const folder = await sensitiveFolderFor(me);
      await verifiedFactor(me);
      await db.query("update public.folders set sensitive = false where id = $1", [folder]);
      const [row] = await (await asService(db))<Claimed>("select * from portal.claim_security_alerts(10)");
      expect(row.person_opens_sensitive).toBe(true);
    });
  });

  it("leaves a super admin out of their own admin list", async () => {
    const svc = await asService(db);
    await verifiedFactor(boss);
    const [row] = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
    expect(row.person_email).toBe("super@kclc.test");
    expect(row.admin_emails).toEqual(["super2@kclc.test"]);
  });

  it("a sent alert is deleted; a failed one keeps retrying across the day, never more than 30 minutes apart", async () => {
    const svc = await asService(db);
    await verifiedFactor(me);
    let [row] = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
    await svc("select portal.finish_security_alert($1, false)", [row.id]);
    expect(await outbox()).toMatchObject([{ status: "queued", attempts: 1 }]);
    expect((await svc<{ v: boolean }>("select portal.security_alerts_due() as v"))[0].v).toBe(false);

    // A long outage: the tenth failure two hours in is still queued, back in at most 30 minutes.
    for (let i = 2; i <= 10; i += 1) {
      await db.query("update portal.security_alert_outbox set send_after = now()");
      [row] = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
      await svc("select portal.finish_security_alert($1, false)", [row.id]);
    }
    await db.query("update portal.security_alert_outbox set created_at = now() - interval '2 hours'");
    await db.query("update portal.security_alert_outbox set send_after = now()");
    [row] = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
    await svc("select portal.finish_security_alert($1, false)", [row.id]);
    expect(await outbox()).toMatchObject([{ status: "queued", attempts: 11 }]);
    const gap = await db.query<{ ok: boolean }>(
      "select send_after <= now() + interval '30 minutes' and send_after > now() + interval '29 minutes' as ok from portal.security_alert_outbox",
    );
    expect(gap.rows[0].ok).toBe(true);
    expect(await auditActions()).toEqual(["mfa.factor_added"]);

    await verifiedFactor(boss);
    const [next] = (await svc<Claimed>("select * from portal.claim_security_alerts(10)")).filter((r) => r.id !== row.id);
    await svc("select portal.finish_security_alert($1, true)", [next.id]);
    expect((await outbox()).map((r) => r.profile_id)).toEqual([me]);
  });

  it("a failure more than 24 hours after the alert was queued kills it and says so in the audit log", async () => {
    const svc = await asService(db);
    await verifiedFactor(me);
    await db.query("update portal.security_alert_outbox set created_at = now() - interval '24 hours 1 minute'");
    const [row] = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
    await svc("select portal.finish_security_alert($1, false)", [row.id]);
    expect(await outbox()).toMatchObject([{ status: "dead" }]);
    const { rows } = await db.query<{ action: string; target_type: string; target_id: string; detail: Record<string, unknown> }>(
      "select action, target_type, target_id, detail from public.audit_log where action = 'mfa.alert_undelivered'",
    );
    expect(rows).toEqual([
      { action: "mfa.alert_undelivered", target_type: "profile", target_id: me, detail: { alert_id: row.id, event: "factor_added", reason: "retries_ran_out" } },
    ]);
  });

  it("an alert with nobody to email is deleted but leaves an audit row", async () => {
    const svc = await asService(db);
    await verifiedFactor(me);
    const [row] = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
    await svc("select portal.finish_security_alert($1, true, true)", [row.id]);
    expect(await outbox()).toEqual([]);
    const { rows } = await db.query<{ target_id: string; detail: Record<string, unknown> }>(
      "select target_id, detail from public.audit_log where action = 'mfa.alert_undelivered'",
    );
    expect(rows).toEqual([{ target_id: me, detail: { alert_id: row.id, event: "factor_added", reason: "no_recipient" } }]);
  });

  it("keeps the person's name as it was when queued, so a retry sends the same email", async () => {
    const svc = await asService(db);
    await verifiedFactor(me);
    await db.query("update public.profiles set full_name = 'Renamed' where id = $1", [me]);
    const [row] = await svc<Claimed>("select * from portal.claim_security_alerts(10)");
    expect(row.person_name).toBe("Tia Team");
  });

  it("emails at most 3 alerts per person per hour; the rest are recorded, not dropped", async () => {
    const svc = await asService(db);
    for (let i = 0; i < 2; i += 1) await verifiedFactor(me);
    // Sent alerts still count toward the hour.
    for (const r of await svc<Claimed>("select * from portal.claim_security_alerts(10)")) {
      await svc("select portal.finish_security_alert($1, true)", [r.id]);
    }
    for (let i = 0; i < 3; i += 1) await verifiedFactor(me);
    await verifiedFactor(boss);
    expect((await outbox()).map((r) => r.profile_id)).toEqual([me, boss]);
    const { rows } = await db.query<{ emailed: boolean }>(
      "select (detail ->> 'emailed')::boolean as emailed from public.audit_log where action = 'mfa.factor_added' and target_id = $1 order by id",
      [me],
    );
    expect(rows.map((r) => r.emailed)).toEqual([true, true, true, false, false]);

    // An hour later the person can be emailed again.
    await db.query("update public.audit_log set created_at = now() - interval '61 minutes'");
    await verifiedFactor(me);
    expect((await outbox()).filter((r) => r.profile_id === me)).toHaveLength(2);
  });

  it("one person's backlog can't starve another person's alert", async () => {
    const svc = await asService(db);
    for (let i = 0; i < 3; i += 1) await verifiedFactor(me);
    await verifiedFactor(boss);
    const claimed = await svc<Claimed>("select * from portal.claim_security_alerts(2)");
    expect(claimed.map((r) => r.person_email).sort()).toEqual(["super@kclc.test", "team@kclc.test"]);
  });

  it("reclaims an alert left in sending for more than 5 minutes", async () => {
    const svc = await asService(db);
    await verifiedFactor(me);
    await svc("select * from portal.claim_security_alerts(10)");
    await db.query("update portal.security_alert_outbox set claimed_at = now() - interval '6 minutes'");
    expect((await svc<{ v: boolean }>("select portal.security_alerts_due() as v"))[0].v).toBe(true);
    expect(await svc("select * from portal.claim_security_alerts(10)")).toHaveLength(1);
  });

  it("rejects a limit out of range", async () => {
    const svc = await asService(db);
    expect(await sqlState(svc("select * from portal.claim_security_alerts(0)"))).toBe("22023");
    expect(await sqlState(svc("select * from portal.claim_security_alerts(501)"))).toBe("22023");
  });

  it("prunes dead alerts after 30 days and ledger rows 24 months after removal", async () => {
    const svc = await asService(db);
    const gone = await verifiedFactor(me);
    const kept = await verifiedFactor(boss);
    await db.query(
      "update portal.mfa_factor_ledger set unenrolled_at = now() - interval '25 months' where factor_id = $1",
      [gone],
    );
    await db.query("update portal.mfa_factor_ledger set unenrolled_at = now() - interval '23 months' where factor_id = $1", [kept]);
    const never = await factor(me);
    await audit("factor_in_progress", me, { factor_id: never, factor_type: "totp" });
    await db.query("update portal.mfa_factor_ledger set enrolled_at = now() - interval '31 days' where factor_id = $1", [never]);
    await db.query("update portal.security_alert_outbox set status = 'dead', created_at = now() - interval '31 days' where profile_id = $1", [me]);

    expect((await svc<{ n: number }>("select portal.prune_security_alerts() as n"))[0].n).toBe(3);
    expect(await ledger(gone)).toBeUndefined();
    expect(await ledger(never)).toBeUndefined();
    expect(await ledger(kept)).toBeDefined();
    expect((await outbox()).map((r) => r.profile_id)).toEqual([boss]);
  });
});

describe("N2: an unlock forgives only attempts from the same session", () => {
  let team: string;
  let folder: string;
  let factorId: string;

  beforeEach(async () => {
    db = await createTestDb();
    team = await person("team@kclc.test");
    const { rows: m } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ('altar-call', 'Altar Call') returning id");
    await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [m[0].id, team]);
    const { rows: fo } = await db.query<{ id: string }>(
      "insert into public.folders (name, ministry_id, visibility) values ('Prayer requests', $1, 'ministry') returning id",
      [m[0].id],
    );
    folder = fo[0].id;
    await db.query("update public.folders set sensitive = true where id = $1", [folder]);
    factorId = await verifiedFactor(team, 30);
  });

  async function begin(sessionId: string): Promise<boolean> {
    const q = await asUser(db, team, { aal: "aal2", sessionId });
    return (await q<{ v: boolean }>(BEGIN, [folder]))[0].v;
  }

  async function grant(sessionId: string): Promise<void> {
    await (await asService(db))(GRANT, [team, sessionId, folder, factorId]);
  }

  it("wrong codes in another session still count after this session unlocks", async () => {
    const mine = defaultSessionId(team);
    for (let i = 0; i < 4; i += 1) expect(await begin(OTHER_SESSION)).toBe(true);
    expect(await begin(mine)).toBe(true);
    await grant(mine);
    // Four other-session attempts still count; the forgiven one doesn't.
    expect(await begin(mine)).toBe(true);
    expect(await begin(mine)).toBe(false);
  });

  it("attempts in the same session before an unlock are forgiven", async () => {
    const mine = defaultSessionId(team);
    for (let i = 0; i < 4; i += 1) expect(await begin(mine)).toBe(true);
    await grant(mine);
    for (let i = 0; i < 5; i += 1) expect(await begin(mine)).toBe(true);
    expect(await begin(mine)).toBe(false);
  });

  it("stamps the session on attempt and unlock rows", async () => {
    const mine = defaultSessionId(team);
    await begin(mine);
    await grant(mine);
    const { rows } = await db.query<{ kind: string; session_id: string | null }>(
      "select kind::text, session_id from public.sensitive_access_log order by id",
    );
    expect(rows).toEqual([
      { kind: "unlock_attempt", session_id: mine },
      { kind: "unlock", session_id: mine },
    ]);
  });
});
