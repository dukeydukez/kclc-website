import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb, type Query } from "./db";

// View-as, task 1: the session table, portal.viewer_id(), start/end, my_view_state
// and the prune of expired rows. Spec: docs/superpowers/specs/2026-12-27-portal-view-as-design.md.

type ChurchRole = "super_admin" | "admin" | "leadership" | "staff";
type Status = "pending" | "approved" | "suspended" | "declined";

const SESSION = "11111111-1111-4111-8111-111111111111";
const OTHER_SESSION = "22222222-2222-4222-8222-222222222222";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, role: ChurchRole = "staff", status: Status = "approved"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = $3::account_status, church_role = $2::church_role, details_answered_at = now(),
            mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership') then '2999-01-01'::date end
      where id = $1`,
    [rows[0].id, role, status],
  );
  return rows[0].id;
}

async function ministry(name: string, archived = false): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name, archived) values ($1, $2, $3) returning id",
    [name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, archived],
  );
  return rows[0].id;
}

async function join(ministryId: string, profileId: string): Promise<void> {
  await db.query("insert into public.ministry_members (ministry_id, profile_id) values ($1, $2)", [ministryId, profileId]);
}

function as(id: string, sessionId: string | null = SESSION, aal: "aal1" | "aal2" = "aal2"): Promise<Query> {
  return asUser(db, id, { aal, sessionId });
}

async function one<T>(q: Query, sql: string, params: unknown[] = []): Promise<T> {
  const rows = await q<Record<string, T>>(sql, params);
  return Object.values(rows[0])[0];
}

async function sessionRows(): Promise<{ session_id: string; admin_id: string; target_id: string }[]> {
  const { rows } = await db.query<{ session_id: string; admin_id: string; target_id: string }>(
    "select session_id, admin_id, target_id from portal.view_as_sessions order by started_at",
  );
  return rows;
}

type AuditRow = { actor_id: string; action: string; target_type: string; target_id: string; detail: Record<string, unknown> };

async function audit(): Promise<AuditRow[]> {
  const { rows } = await db.query<AuditRow>(
    "select actor_id, action, target_type, target_id, detail from public.audit_log where action like 'view_as.%' order by id",
  );
  return rows;
}

async function viewState(q: Query): Promise<Record<string, unknown>> {
  const rows = await q<Record<string, unknown>>("select * from portal.my_view_state()");
  return rows[0];
}

describe("start_view_as and viewer_id", () => {
  it("super admin at aal2 starts and viewer_id names the target", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    const expires = new Date(await one<string>(q, "select portal.start_view_as($1)", [target])).getTime();
    const ahead = (expires - Date.now()) / 60_000;
    expect(ahead).toBeGreaterThan(29);
    expect(ahead).toBeLessThan(31);
    expect(await one(q, "select portal.viewer_id()")).toBe(target);
    expect(await one(q, "select portal.is_viewing()")).toBe(true);
  });

  it("without a row viewer_id is the caller and is_viewing is false", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const q = await as(admin);
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect(await one(q, "select portal.is_viewing()")).toBe(false);
  });

  it("refuses at aal1", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin, SESSION, "aal1");
    await expect(q("select portal.start_view_as($1)", [target])).rejects.toThrow(/42501|super admin/);
    expect(await sessionRows()).toEqual([]);
  });

  it("refuses admin and leadership", async () => {
    const target = await person("celine@kclc.test");
    for (const role of ["admin", "leadership"] as const) {
      const caller = await person(`${role}@kclc.test`, role);
      const q = await as(caller);
      await expect(q("select portal.start_view_as($1)", [target])).rejects.toThrow(/42501|super admin/);
    }
    expect(await sessionRows()).toEqual([]);
  });

  it("refuses with no session id", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin, null);
    await expect(q("select portal.start_view_as($1)", [target])).rejects.toThrow(/42501|super admin/);
    expect(await sessionRows()).toEqual([]);
  });

  it("refuses a pending, suspended or declined target", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const q = await as(admin);
    for (const status of ["pending", "suspended", "declined"] as const) {
      const target = await person(`${status}@kclc.test`, "staff", status);
      await expect(q("select portal.start_view_as($1)", [target])).rejects.toMatchObject({ code: "22023" });
    }
    expect(await sessionRows()).toEqual([]);
  });

  it("refuses a Super Admin target", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const other = await person("second@kclc.test", "super_admin");
    const q = await as(admin);
    await expect(q("select portal.start_view_as($1)", [other])).rejects.toMatchObject({ code: "22023" });
    expect(await sessionRows()).toEqual([]);
    expect(await audit()).toEqual([]);
  });

  it("refuses when the sign-in session is not at two-step, whatever the token says", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await db.query("update auth.sessions set aal = 'aal1' where id = $1", [SESSION]);
    await expect(q("select portal.start_view_as($1)", [target])).rejects.toMatchObject({ code: "42501" });
    await db.query("delete from auth.sessions where id = $1", [SESSION]);
    await expect(q("select portal.start_view_as($1)", [target])).rejects.toMatchObject({ code: "42501" });
    expect(await sessionRows()).toEqual([]);
  });

  it("refuses self", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const q = await as(admin);
    await expect(q("select portal.start_view_as($1)", [admin])).rejects.toMatchObject({ code: "22023" });
  });

  it("refuses an unknown id", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const q = await as(admin);
    await expect(
      q("select portal.start_view_as($1)", ["33333333-3333-4333-8333-333333333333"]),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(q("select portal.start_view_as(null)")).rejects.toMatchObject({ code: "22023" });
  });

  it("logs view_as.start with the target", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    await (await as(admin))("select portal.start_view_as($1)", [target]);
    expect(await audit()).toEqual([
      { actor_id: admin, action: "view_as.start", target_type: "profile", target_id: target, detail: {} },
    ]);
  });

  it("a second start replaces the target and logs the switch", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const first = await person("celine@kclc.test");
    const second = await person("marcus@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [first]);
    await q("select portal.start_view_as($1)", [second]);
    const rows = await sessionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ session_id: SESSION, admin_id: admin, target_id: second });
    expect(await one(q, "select portal.viewer_id()")).toBe(second);
    expect((await audit()).map((r) => [r.action, r.target_id, r.detail])).toEqual([
      ["view_as.start", first, {}],
      ["view_as.end", first, { reason: "switch" }],
      ["view_as.start", second, {}],
    ]);
  });

  it("a start over an expired row logs that row as expired, not switched", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const first = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [first]);
    await db.query("update portal.view_as_sessions set expires_at = now() - interval '1 second'");
    await q("select portal.start_view_as($1)", [first]);
    expect((await audit()).map((r) => [r.action, r.detail])).toEqual([
      ["view_as.start", {}],
      ["view_as.end", { reason: "expired" }],
      ["view_as.start", {}],
    ]);
    expect(await one(q, "select portal.viewer_id()")).toBe(first);
  });
});

describe("end_view_as", () => {
  it("end_view_as ends viewing and logs the reason", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    expect(await one(q, "select portal.end_view_as()")).toBe(true);
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    const ends = (await audit()).filter((r) => r.action === "view_as.end");
    expect(ends).toEqual([
      { actor_id: admin, action: "view_as.end", target_type: "profile", target_id: target, detail: { reason: "exit" } },
    ]);
    expect(await one(q, "select portal.end_view_as('sign_out')")).toBe(false);
    expect((await audit()).filter((r) => r.action === "view_as.end")).toHaveLength(1);
  });

  it("end_view_as refuses an unknown reason", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const q = await as(admin);
    await expect(q("select portal.end_view_as('bored')")).rejects.toMatchObject({ code: "22023" });
    await expect(q("select portal.end_view_as(null)")).rejects.toMatchObject({ code: "22023" });
  });
});

describe("viewing ends without end_view_as", () => {
  it("expiry ends viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    await db.query("update portal.view_as_sessions set expires_at = now() - interval '1 second'");
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect(await one(q, "select portal.is_viewing()")).toBe(false);
    const state = await viewState(q);
    expect(state.view_lapsed).toBe("expired");
    expect(state.viewing_as_id).toBeNull();
    expect(state.view_expires_at).toBeNull();
  });

  it("demotion mid-view ends viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    // The profile guard keeps at least one approved super admin.
    await person("backup@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    await db.query("update public.profiles set church_role = 'admin' where id = $1", [admin]);
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect((await viewState(q)).view_lapsed).toBe("access");
  });

  it("suspension mid-view ends viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    // The profile guard keeps at least one approved super admin.
    await person("backup@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    await db.query("update public.profiles set status = 'suspended' where id = $1", [admin]);
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect((await viewState(q)).view_lapsed).toBe("access");
  });

  it("losing two-step mid-view ends viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    await (await as(admin))("select portal.start_view_as($1)", [target]);
    // Same sign-in session, now at aal1 (factor removed or reset by another Super Admin).
    const dropped = await as(admin, SESSION, "aal1");
    expect(await one(dropped, "select portal.viewer_id()")).toBe(admin);
    expect(await one(dropped, "select portal.is_viewing()")).toBe(false);
    const state = await viewState(dropped);
    expect(state.view_lapsed).toBe("access");
    expect(state.viewing_as_id).toBeNull();
  });

  it("a signed-out or revoked session ends viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    expect(await one(q, "select portal.viewer_id()")).toBe(target);
    await db.query("delete from auth.sessions where id = $1", [SESSION]);
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect(await one(q, "select portal.is_viewing()")).toBe(false);
    expect((await viewState(q)).view_lapsed).toBe("access");
  });

  it("a session past its not_after ends viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    await db.query("update auth.sessions set not_after = now() - interval '1 second' where id = $1", [SESSION]);
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect((await viewState(q)).view_lapsed).toBe("access");
  });

  it("a two-step reset ends viewing even while the token still says aal2", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    // Auth drops the session to aal1 when two-step is reset; the old token keeps aal2 until it expires.
    await db.query("update auth.sessions set aal = 'aal1' where id = $1", [SESSION]);
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect(await one(q, "select portal.is_viewing()")).toBe(false);
    expect((await viewState(q)).view_lapsed).toBe("access");
  });

  it("a target promoted to Super Admin mid-view ends viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    await db.query(
      "update public.profiles set church_role = 'super_admin', mfa_required_from = '2999-01-01' where id = $1",
      [target],
    );
    expect(await one(q, "select portal.viewer_id()")).toBe(admin);
    expect(await one(q, "select portal.is_viewing()")).toBe(false);
    const state = await viewState(q);
    expect(state.view_lapsed).toBe("access");
    expect(state.viewing_as_id).toBeNull();
  });

  it("another session of the same admin is not viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    await (await as(admin))("select portal.start_view_as($1)", [target]);
    const other = await as(admin, OTHER_SESSION);
    expect(await one(other, "select portal.is_viewing()")).toBe(false);
    expect(await one(other, "select portal.viewer_id()")).toBe(admin);
    expect((await viewState(other)).view_lapsed).toBeNull();
  });

  it("another admin cannot ride the session id", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const rider = await person("second@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    await (await as(admin))("select portal.start_view_as($1)", [target]);
    const q = await as(rider);
    expect(await one(q, "select portal.viewer_id()")).toBe(rider);
    expect(await one(q, "select portal.is_viewing()")).toBe(false);
    expect(await one(q, "select portal.end_view_as()")).toBe(false);
    expect(await sessionRows()).toHaveLength(1);
  });
});

describe("my_view_state", () => {
  it("my_view_state describes the real caller while viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const youth = await ministry("Youth");
    const choir = await ministry("Choir");
    const old = await ministry("Old Outreach", true);
    for (const m of [youth, choir, old]) await join(m, target);
    await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'verified')", [target]);
    const q = await as(admin);
    await q("select portal.start_view_as($1)", [target]);
    const state = await viewState(q);
    expect(state).toMatchObject({
      status: "approved",
      church_role: "super_admin",
      sensitive_member: false,
      viewing_as_id: target,
      viewing_as_name: "celine",
      viewing_as_role: "staff",
      viewing_as_ministries: ["Choir", "Youth"],
      viewing_as_mfa_enrolled: true,
      view_lapsed: null,
    });
    expect(state.details_answered_at).not.toBeNull();
    expect(new Date(state.view_expires_at as string).getTime()).toBeGreaterThan(Date.now());
  });

  it("my_view_state has no viewing columns when not viewing", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const state = await viewState(await as(admin));
    expect(state).toMatchObject({
      church_role: "super_admin",
      viewing_as_id: null,
      viewing_as_ministries: null,
      viewing_as_mfa_enrolled: null,
      view_expires_at: null,
      view_lapsed: null,
    });
  });
});

describe("view_as_sessions access", () => {
  it("authenticated cannot read or write view_as_sessions directly", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const q = await as(admin);
    await expect(q("select * from portal.view_as_sessions")).rejects.toThrow(/permission denied/);
    await expect(
      q("insert into portal.view_as_sessions (session_id, admin_id, target_id, expires_at) values ($1, $2, $3, now() + interval '1 hour')", [
        SESSION,
        admin,
        target,
      ]),
    ).rejects.toThrow(/permission denied/);
    await expect(q("delete from portal.view_as_sessions")).rejects.toThrow(/permission denied/);
  });
});

describe("prune_logs", () => {
  it("prune_logs sweeps expired rows and logs them", async () => {
    const admin = await person("dwayne@kclc.test", "super_admin");
    const target = await person("celine@kclc.test");
    const live = await person("marcus@kclc.test");
    await (await as(admin))("select portal.start_view_as($1)", [target]);
    await (await as(admin, OTHER_SESSION))("select portal.start_view_as($1)", [live]);
    await db.query("update portal.view_as_sessions set expires_at = now() - interval '1 second' where session_id = $1", [SESSION]);
    await (await asService(db))("select portal.prune_logs()");
    const rows = await sessionRows();
    expect(rows.map((r) => r.target_id)).toEqual([live]);
    const ends = (await audit()).filter((r) => r.action === "view_as.end");
    expect(ends).toEqual([
      { actor_id: admin, action: "view_as.end", target_type: "profile", target_id: target, detail: { reason: "expired" } },
    ]);
  });
});
