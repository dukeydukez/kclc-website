import { afterEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applyMigrationsFrom, asService, asUser, createTestDb } from "./db";

// Migration 20261222000300: the `member` church role is retired. The portal is
// for approved staff only, never volunteers or congregation members. Postgres
// can't drop an enum value, so existing rows move to `staff` (same access: no
// rule ever told the two apart) and a check constraint refuses `member` from
// every writer from then on.

const MIGRATION = "20261222000300";
const BUILD_TIMEOUT = 60_000;

let db: PGlite;

afterEach(async () => {
  await db.close();
});

async function person(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, '{}') returning id",
    [email],
  );
  return rows[0].id;
}

async function roleOf(id: string): Promise<string> {
  const { rows } = await db.query<{ church_role: string }>("select church_role from public.profiles where id = $1", [id]);
  return rows[0].church_role;
}

describe("retiring the member role", () => {
  it("moves existing member rows to staff, audits each move and leaves other roles alone", async () => {
    db = await createTestDb({ before: MIGRATION });
    const member = await person("m@kclc.test");
    const staff = await person("s@kclc.test");
    await db.query("update public.profiles set status = 'approved', church_role = 'member' where id = $1", [member]);
    await db.query("update public.profiles set status = 'approved' where id = $1", [staff]);

    await applyMigrationsFrom(db, MIGRATION);

    expect(await roleOf(member)).toBe("staff");
    expect(await roleOf(staff)).toBe("staff");
    const { rows } = await db.query<{ detail: unknown }>(
      "select detail from public.audit_log where action = 'profile.church_role' and target_id = $1 and detail ->> 'from' = 'member'",
      [member],
    );
    expect(rows).toEqual([{ detail: { from: "member", to: "staff" } }]);
  }, BUILD_TIMEOUT);

  it("refuses member from the migration role and the service role", async () => {
    db = await createTestDb();
    const id = await person("s@kclc.test");
    await expect(
      db.query("update public.profiles set church_role = 'member' where id = $1", [id]),
    ).rejects.toThrow(/check constraint/);
    const svc = await asService(db);
    await expect(
      svc("update public.profiles set church_role = 'member' where id = $1", [id]),
    ).rejects.toThrow(/check constraint/);
    expect(await roleOf(id)).toBe("staff");
  }, BUILD_TIMEOUT);

  it("refuses member from an admin at aal2 through the API", async () => {
    db = await createTestDb();
    const admin = await person("a@kclc.test");
    await db.query(
      "update public.profiles set status = 'approved', church_role = 'super_admin', mfa_required_from = '2999-01-01' where id = $1",
      [admin],
    );
    const staff = await person("s@kclc.test");
    await db.query("update public.profiles set status = 'approved' where id = $1", [staff]);
    const q = await asUser(db, admin, { aal: "aal2" });
    await expect(
      q("update public.profiles set church_role = 'member' where id = $1", [staff]),
    ).rejects.toThrow(/check constraint/);
    expect(await roleOf(staff)).toBe("staff");
  }, BUILD_TIMEOUT);
});
