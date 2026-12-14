import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asUser, createTestDb } from "./db";

type ChurchRole = "admin" | "leadership" | "staff" | "member";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, role: ChurchRole, status = "approved", mfaFrom: string | null = null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    "update public.profiles set status = $2::account_status, church_role = $3::church_role, mfa_required_from = $4::date where id = $1",
    [rows[0].id, status, role, mfaFrom],
  );
  return rows[0].id;
}

async function eventOwnedBy(owner: string, visibility = "staff"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.events (title, starts_at, ends_at, owner_id, created_by, visibility)
     values ('Youth night', '2027-02-12 19:00-05', '2027-02-12 21:00-05', $1, $1, $2::event_visibility) returning id`,
    [owner, visibility],
  );
  return rows[0].id;
}

const CONTACT = "select full_name, email from portal.event_owner_contact($1)";
const DECIDE = "update public.events set status = $2::event_status where id = $1";

describe("portal.event_owner_contact", () => {
  it("gives the leader who just decided the owner's name and email, even when the owner hides them", async () => {
    const owner = await person("owner@kclc.test", "staff");
    const lead = await person("lead@kclc.test", "leadership");
    const id = await eventOwnedBy(owner);
    const asLead = await asUser(db, lead);
    await asLead(DECIDE, [id, "confirmed"]);
    expect(await asLead(CONTACT, [id])).toEqual([{ full_name: "owner", email: "owner@kclc.test" }]);
  });

  it("works after a decline too", async () => {
    const owner = await person("owner@kclc.test", "staff");
    const lead = await person("lead@kclc.test", "leadership");
    const id = await eventOwnedBy(owner);
    const asLead = await asUser(db, lead);
    await asLead(DECIDE, [id, "declined"]);
    expect(await asLead(CONTACT, [id])).toHaveLength(1);
  });

  it("returns nothing to leadership for an event they didn't decide", async () => {
    const owner = await person("owner@kclc.test", "staff");
    const lead = await person("lead@kclc.test", "leadership");
    const other = await person("other@kclc.test", "leadership");
    const decided = await eventOwnedBy(owner);
    const untouched = await eventOwnedBy(owner);
    await (await asUser(db, lead))(DECIDE, [decided, "confirmed"]);
    const asOther = await asUser(db, other);
    expect(await asOther(CONTACT, [decided])).toEqual([]);
    expect(await asOther(CONTACT, [untouched])).toEqual([]);
  });

  it("returns nothing once the ten-minute window has passed", async () => {
    const owner = await person("owner@kclc.test", "staff");
    const lead = await person("lead@kclc.test", "leadership");
    const id = await eventOwnedBy(owner);
    const asLead = await asUser(db, lead);
    await asLead(DECIDE, [id, "confirmed"]);
    await db.query("update public.events set approved_at = now() - interval '11 minutes' where id = $1", [id]);
    expect(await asLead(CONTACT, [id])).toEqual([]);
  });

  it("returns nothing to staff, to anon and to leadership stuck at aal1 past their two-step date", async () => {
    const owner = await person("owner@kclc.test", "staff");
    const staff = await person("staff@kclc.test", "staff");
    const lead = await person("lead@kclc.test", "leadership", "approved", "2026-01-01");
    const id = await eventOwnedBy(owner);
    const leadAal2 = await asUser(db, lead, { aal: "aal2" });
    await leadAal2(DECIDE, [id, "confirmed"]);
    expect(await (await asUser(db, staff))(CONTACT, [id])).toEqual([]);
    expect(await (await asUser(db, lead))(CONTACT, [id])).toEqual([]);
    expect(await leadAal2(CONTACT, [id])).toHaveLength(1);
    await expect((await asAnon(db))(CONTACT, [id])).rejects.toThrow(/permission denied/);
  });

  it("returns nothing for a suspended leader or a suspended owner", async () => {
    const owner = await person("owner@kclc.test", "staff");
    const suspendedLead = await person("gone@kclc.test", "leadership", "suspended");
    const lead = await person("lead@kclc.test", "admin");
    const id = await eventOwnedBy(owner);
    const asLead = await asUser(db, lead);
    await asLead(DECIDE, [id, "confirmed"]);
    await db.query("update public.events set approved_by = $2 where id = $1", [id, suspendedLead]);
    expect(await (await asUser(db, suspendedLead))(CONTACT, [id])).toEqual([]);
    await db.query("update public.events set approved_by = $2 where id = $1", [id, lead]);
    await db.query("update public.profiles set status = 'suspended' where id = $1", [owner]);
    expect(await asLead(CONTACT, [id])).toEqual([]);
  });
});
