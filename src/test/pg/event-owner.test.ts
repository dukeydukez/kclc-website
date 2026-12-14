import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asUser, createTestDb } from "./db";

// Task 15a dropped portal.event_owner_contact: a leader could flip an event's
// status through PostgREST and then read the owner's email for ten minutes.
// The owner's address is now read server-only, after the action re-reads its
// own decision as the user (src/lib/portal/calendar/owner-contact.ts).

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function leader(): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ('lead@kclc.test', '{}') returning id",
  );
  await db.query("update public.profiles set status = 'approved', church_role = 'leadership', mfa_required_from = '2999-01-01' where id = $1", [rows[0].id]);
  return rows[0].id;
}

const CONTACT = "select * from portal.event_owner_contact(gen_random_uuid())";

describe("portal.event_owner_contact", () => {
  it("can no longer be executed by authenticated leadership", async () => {
    const lead = await leader();
    await expect((await asUser(db, lead, { aal: "aal2" }))(CONTACT)).rejects.toThrow(/does not exist|permission denied/);
  });

  it("can't be executed by anon either", async () => {
    await expect((await asAnon(db))(CONTACT)).rejects.toThrow(/does not exist|permission denied/);
  });

  it("is gone from the schema", async () => {
    const { rows } = await db.query(
      "select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'portal' and p.proname = 'event_owner_contact'",
    );
    expect(rows).toEqual([]);
  });
});
