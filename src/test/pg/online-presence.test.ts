import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Aal } from "./db";

// Migration 20261219000100: show_online and the Realtime policies that let
// every approved staff member announce presence on portal:online while only
// admins can read it.

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, opts: { role?: string; status?: string; mfaFrom?: string } = {}): Promise<string> {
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

const TOPIC = "portal:online";

/** One row per extension on the topic, written by the service role. */
async function seedMessages(topic = TOPIC): Promise<void> {
  const svc = await asService(db);
  for (const extension of ["broadcast", "presence"]) {
    await svc("insert into realtime.messages (topic, extension) values ($1, $2)", [topic, extension]);
  }
}

/** Runs `sql` as the user with the Realtime topic set the way the Realtime server sets it. */
async function asTopicUser(id: string, topic: string, aal: Aal = "aal1") {
  return async (sql: string, params: unknown[] = []) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: id, role: "authenticated", aal }),
      ]);
      await tx.query("select set_config('realtime.topic', $1, true)", [topic]);
      await tx.query("set local role authenticated");
      return (await tx.query<Record<string, unknown>>(sql, params)).rows;
    });
}

async function canRead(id: string, extension: string, opts: { topic?: string; aal?: Aal } = {}): Promise<number> {
  const q = await asTopicUser(id, opts.topic ?? TOPIC, opts.aal);
  const rows = await q("select count(*)::int as n from realtime.messages where extension = $1", [extension]);
  return Number(rows[0].n);
}

async function writeState(id: string, extension: string, opts: { topic?: string; aal?: Aal } = {}): Promise<string | undefined> {
  const q = await asTopicUser(id, opts.topic ?? TOPIC, opts.aal);
  return sqlState(q("insert into realtime.messages (topic, extension) values ($1, $2)", [opts.topic ?? TOPIC, extension]));
}

describe("portal:online Realtime policies", () => {
  it("staff can announce presence but not read it", async () => {
    const s = await person("staff@kclc.test");
    await seedMessages();
    expect(await writeState(s, "presence")).toBeUndefined();
    expect(await canRead(s, "presence")).toBe(0);
  });

  it("staff can read broadcast so the join succeeds, but never send it", async () => {
    const s = await person("staff@kclc.test");
    await seedMessages();
    expect(await canRead(s, "broadcast")).toBe(1);
    expect(await writeState(s, "broadcast")).toBe("42501");
  });

  it("admin and super admin can read presence", async () => {
    const a = await person("admin@kclc.test", { role: "admin", mfaFrom: "2999-01-01" });
    const sa = await person("super@kclc.test", { role: "super_admin", mfaFrom: "2999-01-01" });
    const aal2 = await person("aal2@kclc.test", { role: "admin", mfaFrom: "2020-01-01" });
    await seedMessages();
    expect(await canRead(a, "presence")).toBe(1);
    expect(await canRead(sa, "presence")).toBe(1);
    expect(await canRead(aal2, "presence", { aal: "aal2" })).toBe(1);
    expect(await writeState(a, "presence")).toBeUndefined();
    expect(await writeState(a, "broadcast")).toBe("42501");
  });

  it("admin past the MFA date without aal2 cannot read or announce", async () => {
    const a = await person("admin@kclc.test", { role: "admin", mfaFrom: "2020-01-01" });
    await seedMessages();
    expect(await canRead(a, "presence")).toBe(0);
    expect(await canRead(a, "broadcast")).toBe(0);
    expect(await writeState(a, "presence")).toBe("42501");
  });

  it("pending and non-approved accounts can do nothing", async () => {
    // account_status has no 'offboarded' value; declined and suspended are the other closed states.
    await seedMessages();
    for (const status of ["pending", "declined", "suspended"]) {
      const id = await person(`${status}@kclc.test`, { status });
      expect(await canRead(id, "broadcast")).toBe(0);
      expect(await canRead(id, "presence")).toBe(0);
      expect(await writeState(id, "presence")).toBe("42501");
      expect(await writeState(id, "broadcast")).toBe("42501");
    }
  });

  it("another topic is closed", async () => {
    const a = await person("admin@kclc.test", { role: "admin" });
    await seedMessages("portal:other");
    expect(await canRead(a, "broadcast", { topic: "portal:other" })).toBe(0);
    expect(await canRead(a, "presence", { topic: "portal:other" })).toBe(0);
    expect(await writeState(a, "presence", { topic: "portal:other" })).toBe("42501");
  });
});

describe("profiles.show_online", () => {
  it("defaults to true and the owner can turn it off", async () => {
    const s = await person("staff@kclc.test");
    const q = await asUser(db, s);
    expect((await q<{ v: boolean }>("select portal.my_show_online() as v"))[0].v).toBe(true);
    // The update needs no column SELECT on show_online: WHERE and RETURNING use id only.
    const updated = await q<{ id: string }>("update public.profiles set show_online = false where id = $1 returning id", [s]);
    expect(updated).toEqual([{ id: s }]);
    expect((await q<{ v: boolean }>("select portal.my_show_online() as v"))[0].v).toBe(false);
  });

  it("nobody can select the column directly, not even their own", async () => {
    const s = await person("staff@kclc.test");
    const other = await person("other@kclc.test");
    const a = await person("admin@kclc.test", { role: "admin" });
    const q = await asUser(db, s);
    expect(await sqlState(q("select show_online from public.profiles where id = $1", [s]))).toBe("42501");
    expect(await sqlState(q("select show_online from public.profiles where id = $1", [other]))).toBe("42501");
    const adminQ = await asUser(db, a, { aal: "aal2" });
    expect(await sqlState(adminQ("select show_online from public.profiles where id = $1", [s]))).toBe("42501");
  });

  it("my_show_online returns only the caller's own value", async () => {
    const s = await person("staff@kclc.test");
    const other = await person("other@kclc.test");
    const svc = await asService(db);
    await svc("update public.profiles set show_online = false where id = $1", [other]);
    const mine = await asUser(db, s);
    expect((await mine<{ v: boolean }>("select portal.my_show_online() as v"))[0].v).toBe(true);
    const theirs = await asUser(db, other);
    expect((await theirs<{ v: boolean }>("select portal.my_show_online() as v"))[0].v).toBe(false);
  });

  it("anon cannot call my_show_online", async () => {
    const anon = await asAnon(db);
    expect(await sqlState(anon("select portal.my_show_online()"))).toBe("42501");
  });

  it("an admin cannot change someone else's show_online", async () => {
    const s = await person("staff@kclc.test");
    const a = await person("admin@kclc.test", { role: "admin" });
    const sa = await person("super@kclc.test", { role: "super_admin" });
    // RLS lets only a super admin touch another profile, so the trigger is the guard that stops them.
    const superQ = await asUser(db, sa, { aal: "aal2" });
    expect(await sqlState(superQ("update public.profiles set show_online = false where id = $1", [s]))).toBe("42501");
    // A plain admin matches no row at all; either way the value never moves.
    const adminQ = await asUser(db, a, { aal: "aal2" });
    await adminQ("update public.profiles set show_online = false where id = $1", [s]);
    const svc = await asService(db);
    expect((await svc<{ show_online: boolean }>("select show_online from public.profiles where id = $1", [s]))[0].show_online).toBe(true);
  });
});
