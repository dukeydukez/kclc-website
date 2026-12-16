import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, createTestDb } from "./db";

// Task 6: birthdays live on profiles only, so the website's public calendar
// (portal.public_calendar) never carries one, whoever shares a birthday.

const CALENDAR = "select * from portal.public_calendar($1::timestamptz, $2::timestamptz) order by starts_at, id";
const DAY_MS = 86_400_000;

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
}, 20_000);

afterEach(async () => {
  await db.close();
});

async function approved(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query("update public.profiles set status = 'approved', church_role = 'staff' where id = $1", [rows[0].id]);
  return rows[0].id;
}

/** The Toronto month and day `days` from now. */
function torontoMonthDay(now: Date, days: number): { month: number; day: number } {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date(now.getTime() + days * DAY_MS));
  const [, m, d] = ymd.split("-").map(Number);
  return { month: m, day: d };
}

describe("birthdays and the public calendar", () => {
  it("guard: public_calendar returns the same rows after three people share birthdays, one of them today", async () => {
    const now = new Date();
    const to = new Date(now.getTime() + 400 * DAY_MS);
    const { rows: loc } = await db.query<{ id: string }>("select id from public.locations order by name limit 1");
    await db.query(
      `insert into public.events (title, public_summary, status, visibility, starts_at, ends_at, location_id)
       values ('Carol service', 'Join us.', 'confirmed', 'public', $1, $2, $3)`,
      [new Date(now.getTime() + 10 * DAY_MS).toISOString(), new Date(now.getTime() + 10 * DAY_MS + 2 * 3_600_000).toISOString(), loc[0].id],
    );
    const service = await asService(db);
    const before = await service<Record<string, unknown>>(CALENDAR, [now.toISOString(), to.toISOString()]);
    expect(before).toHaveLength(1);

    const people = await Promise.all(["monique@example.org", "andre@example.org", "grace@example.org"].map(approved));
    const dates = [torontoMonthDay(now, 0), torontoMonthDay(now, 30), torontoMonthDay(now, 200)];
    for (const [i, id] of people.entries()) {
      await db.query(
        "update public.profiles set preferred_name = $2, birthday_month = $3, birthday_day = $4, birth_year = 1970, details_answered_at = now() where id = $1",
        [id, `Person ${i}`, dates[i].month, dates[i].day],
      );
    }

    const after = await service<Record<string, unknown>>(CALENDAR, [now.toISOString(), to.toISOString()]);
    expect(after).toEqual(before);
    expect(after.some((r) => /birthday/i.test(String(r.title)))).toBe(false);
  });
});
