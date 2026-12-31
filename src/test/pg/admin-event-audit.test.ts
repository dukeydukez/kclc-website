import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

// Migration 20261215000900: portal.log_admin_event, the audit writer for admin
// work that isn't about a profile. Admin past the gate and at aal2 only; the
// database stamps the actor. Since 20261231000100 no API role may execute it:
// admin_set_avatar (definer) is its one caller, ministry renames and archives
// are audited by a trigger, and the digest's manual send by the server. The
// body is still exercised here as the function owner with a caller's claims,
// the way a definer caller reaches it.

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});
afterEach(async () => {
  await db.close();
});

async function person(email: string, role: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = 'approved', church_role = $2::church_role, mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership') then '2999-01-01'::date end where id = $1",
    [rows[0].id, role],
  );
  await db.query("delete from public.audit_log");
  return rows[0].id;
}

const LOG = "select portal.log_admin_event($1, $2, $3::uuid, $4::jsonb)";

/** As the owner (a definer caller) with this user's JWT claims, so auth.uid() and aal are theirs. */
function viaDefiner(userId: string, aal: "aal1" | "aal2"): Query {
  return async <T>(sql: string, params: unknown[] = []) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: userId, role: "authenticated", aal }),
      ]);
      return (await tx.query<T>(sql, params)).rows;
    });
}
async function aMinistry(slug = "youth"): Promise<string> {
  const { rows } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ($1, $1) returning id", [slug]);
  return rows[0].id;
}

async function rows() {
  const { rows } = await db.query<{ actor_id: string | null; action: string; target_type: string; target_id: string | null; detail: unknown }>(
    "select actor_id, action, target_type, target_id, detail from public.audit_log order by id",
  );
  return rows;
}

describe("portal.log_admin_event", () => {
  it("stamps the calling admin as actor, whatever the caller would like to claim", async () => {
    const admin = await person("admin@kclc.test", "super_admin");
    const MINISTRY = await aMinistry();
    const q = viaDefiner(admin, "aal2");
    await q(LOG, ["digest.manual_send", "digest", null, JSON.stringify({ week: "2027-03-15", sent: 12, actor_id: "someone-else" })]);
    await q(LOG, ["ministry.rename", "ministry", MINISTRY, JSON.stringify({ old_name: "Youth", name: "Youth Ministry" })]);
    expect(await rows()).toEqual([
      { actor_id: admin, action: "digest.manual_send", target_type: "digest", target_id: null, detail: { week: "2027-03-15", sent: 12, actor_id: "someone-else" } },
      { actor_id: admin, action: "ministry.rename", target_type: "ministry", target_id: MINISTRY, detail: { old_name: "Youth", name: "Youth Ministry" } },
    ]);
  });

  it("accepts every allow-listed action with its own target, and refuses anything else with 22023", async () => {
    const admin = await person("admin@kclc.test", "super_admin");
    const staff = await person("staff@kclc.test", "staff");
    const ministry = await aMinistry();
    const q = viaDefiner(admin, "aal2");
    await q(LOG, ["digest.manual_send", "digest", null, "{}"]);
    await q(LOG, ["ministry.rename", "ministry", ministry, "{}"]);
    await q(LOG, ["ministry.archive", "ministry", ministry, "{}"]);
    await q(LOG, ["profile.avatar_set", "profile", staff, "{}"]);
    await q(LOG, ["profile.avatar_removed", "profile", staff, "{}"]);
    expect((await rows()).map((r) => r.action)).toHaveLength(5);
    for (const action of ["auth.ban", "profile.status", "digest.manual_sendx", "", null]) {
      await expect(q(LOG, [action, "digest", null, "{}"])).rejects.toMatchObject({ code: "22023" });
    }
    await expect(q(LOG, ["ministry.archive", "ministry", ministry, "[1]"])).rejects.toMatchObject({ code: "22023" });
    expect(await rows()).toHaveLength(5);
  });

  // N-1: a row's target must fit its action, so the audit page never shows it as about the wrong thing.
  it.each([
    ["digest.manual_send with a profile target", "digest.manual_send", "profile", "staff"],
    ["digest.manual_send with a target id", "digest.manual_send", "digest", "staff"],
    ["digest.manual_send with no target type", "digest.manual_send", null, null],
    ["ministry.rename aimed at a profile", "ministry.rename", "profile", "staff"],
    ["ministry.rename with no id", "ministry.rename", "ministry", null],
    ["ministry.archive with an id that isn't a ministry", "ministry.archive", "ministry", "staff"],
    ["profile.avatar_set aimed at a ministry", "profile.avatar_set", "ministry", "ministry"],
    ["profile.avatar_set with no id", "profile.avatar_set", "profile", null],
    ["profile.avatar_removed with an id that isn't a profile", "profile.avatar_removed", "profile", "ministry"],
  ])("refuses %s with 22023", async (_label, action, targetType, target) => {
    const admin = await person("admin@kclc.test", "super_admin");
    const staff = await person("staff@kclc.test", "staff");
    const ministry = await aMinistry();
    const ids: Record<string, string> = { staff, ministry };
    const q = viaDefiner(admin, "aal2");
    await expect(q(LOG, [action, targetType, target ? ids[target] : null, "{}"])).rejects.toMatchObject({ code: "22023" });
    expect(await rows()).toEqual([]);
  });

  it("refuses an admin without aal2 with 42501, and anyone who isn't an admin", async () => {
    const admin = await person("admin@kclc.test", "super_admin");
    const staff = await person("staff@kclc.test", "staff");
    await expect(viaDefiner(admin, "aal1")(LOG, ["digest.manual_send", "digest", null, "{}"])).rejects.toMatchObject({ code: "42501" });
    await expect(viaDefiner(staff, "aal2")(LOG, ["digest.manual_send", "digest", null, "{}"])).rejects.toMatchObject({ code: "42501" });
    expect(await rows()).toEqual([]);
  });

  it("no API role may execute it: not anon, not authenticated, not the service role", async () => {
    const admin = await person("admin@kclc.test", "super_admin");
    await expect((await asAnon(db))(LOG, ["digest.manual_send", "digest", null, "{}"])).rejects.toThrow(/permission denied/);
    await expect((await asUser(db, admin, { aal: "aal2" }))(LOG, ["digest.manual_send", "digest", null, "{}"])).rejects.toThrow(
      /permission denied/,
    );
    await expect((await asService(db))(LOG, ["digest.manual_send", "digest", null, "{}"])).rejects.toThrow(/permission denied/);
    const { rows: grants } = await db.query<{ role: string; can: boolean }>(
      `select r as role, has_function_privilege(r, 'portal.log_admin_event(text, text, uuid, jsonb)', 'execute') as can
       from unnest(array['anon', 'authenticated', 'service_role']) r`,
    );
    expect(grants).toEqual([
      { role: "anon", can: false },
      { role: "authenticated", can: false },
      { role: "service_role", can: false },
    ]);
    expect(await rows()).toEqual([]);
  });
});

// Task 10 review minor 2: a ministry's name and archived flag are public copy on
// /events, so the database, not just the app, needs aal2 to change them.
describe("ministries update needs aal2", () => {
  async function ministry(): Promise<string> {
    const { rows } = await db.query<{ id: string }>("insert into public.ministries (slug, name) values ('youth', 'Youth') returning id");
    return rows[0].id;
  }
  const RENAME = "update public.ministries set name = 'Youth Ministry' where id = $1 returning name";
  const ARCHIVE = "update public.ministries set archived = true where id = $1 returning archived";

  it("an admin at aal1 updates nothing", async () => {
    const admin = await person("admin@kclc.test", "super_admin");
    const id = await ministry();
    const q = await asUser(db, admin, { aal: "aal1" });
    expect(await q(RENAME, [id])).toEqual([]);
    expect(await q(ARCHIVE, [id])).toEqual([]);
    const { rows } = await db.query<{ name: string; archived: boolean }>("select name, archived from public.ministries where id = $1", [id]);
    expect(rows).toEqual([{ name: "Youth", archived: false }]);
  });

  it("nobody signed in can delete a ministry, not even an admin at aal2; archiving still works", async () => {
    const admin = await person("admin@kclc.test", "super_admin");
    const id = await ministry();
    const q = await asUser(db, admin, { aal: "aal2" });
    await expect(q("delete from public.ministries where id = $1", [id])).rejects.toThrow(/permission denied/);
    expect(await q(ARCHIVE, [id])).toEqual([{ archived: true }]);
    const { rows } = await db.query("select id from public.ministries where id = $1", [id]);
    expect(rows).toHaveLength(1);
  });

  it("an admin at aal2 renames and archives", async () => {
    const admin = await person("admin@kclc.test", "super_admin");
    const id = await ministry();
    const q = await asUser(db, admin, { aal: "aal2" });
    expect(await q(RENAME, [id])).toEqual([{ name: "Youth Ministry" }]);
    expect(await q(ARCHIVE, [id])).toEqual([{ archived: true }]);
  });

  it("staff at aal2 still can't update a ministry, and an aal1 admin can still add one", async () => {
    const staff = await person("staff@kclc.test", "staff");
    const admin = await person("admin@kclc.test", "super_admin");
    const id = await ministry();
    expect(await (await asUser(db, staff, { aal: "aal2" }))(RENAME, [id])).toEqual([]);
    const added = await (await asUser(db, admin, { aal: "aal1" }))("insert into public.ministries (slug, name) values ('media', 'Media') returning slug");
    expect(added).toEqual([{ slug: "media" }]);
  });
});
