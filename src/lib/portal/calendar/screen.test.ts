import { describe, expect, it } from "vitest";
import { eventSchema } from "./schema";
import { countPriorities } from "./priorities";
import { buildDetail, buildMonthScreen, buildQueue, initialFields, lookupsOf } from "./screen";
import type { CalendarEventRow } from "./view";

const NOW = new Date("2027-03-01T15:00:00Z");
const MAIN = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const ministries = [{ id: YOUTH, name: "Youth" }];
const locations = [{ id: MAIN, name: "Main church area", bookable: true }];

const row = (over: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: "e1",
  title: "Youth games night",
  notes: null,
  starts_at: "2027-03-14T23:00:00Z",
  ends_at: "2027-03-15T01:00:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "proposed",
  visibility: "staff",
  ministry_id: YOUTH,
  location_id: MAIN,
  support_teams: ["media"],
  priority: "growth",
  owner_id: "p1",
  ...over,
});

// Sundays 6:30 to 8:30 PM in the main church area all spring.
const youthNight = row({
  id: "yn",
  title: "Youth Night",
  status: "confirmed",
  starts_at: "2027-03-07T23:30:00Z",
  ends_at: "2027-03-08T01:30:00Z",
  recurrence: "weekly",
  recurrence_until: "2027-06-30",
});

describe("buildQueue", () => {
  it("lists proposed events soonest first with their clashes grouped by event", () => {
    const later = row({ id: "later", title: "Spring concert", starts_at: "2027-05-02T23:00:00Z", ends_at: "2027-05-03T01:00:00Z" });
    const queue = buildQueue([later, row(), youthNight, row({ id: "x", status: "declined" })], lookupsOf(ministries, locations), NOW);
    expect(queue.map((q) => q.eventId)).toEqual(["e1", "later"]);
    expect(queue[0].clashes).toEqual([{ eventId: "yn", title: "Youth Night", count: 1, first: "2027-03-14T22:30:00.000Z" }]);
    expect(queue[0].supportTeams).toEqual(["Media"]);
    expect(queue[0].priority).toBe("Manifest Growth");
    expect(queue[0].leadTime).toBe(true);
  });

  it("a weekly proposal names a clash on every date it hits", () => {
    const weekly = row({ id: "w", recurrence: "weekly", recurrence_until: "2027-04-04" });
    const [entry] = buildQueue([weekly, youthNight], lookupsOf(ministries, locations), NOW);
    expect(entry.clashes).toEqual([{ eventId: "yn", title: "Youth Night", count: 4, first: "2027-03-14T22:30:00.000Z" }]);
  });
});

describe("buildDetail", () => {
  const viewer = { uid: "me", leadership: false, admin: false, leads: [] as string[] };
  const raw = { row: { ...row(), created_by: "someone" }, others: [youthNight], ownerName: "Odette Fraser", ministries, locations };

  it("fills the theme from the Toronto date and lists clashes", () => {
    const d = buildDetail(raw, viewer, NOW);
    expect(d.theme).toBe("March 2027 theme: Life Management");
    expect(d.when).toBe("Sunday, March 14, 2027, 7:00 PM – 9:00 PM");
    expect(d.clashes.map((c) => c.title)).toEqual(["Youth Night"]);
  });

  it("an 11:30 PM January 31 event gets January's theme", () => {
    const d = buildDetail({ ...raw, row: { ...raw.row, starts_at: "2027-02-01T04:30:00Z", ends_at: "2027-02-01T05:30:00Z" } }, viewer, NOW);
    expect(d.theme).toBe("January 2027 theme: Consecration");
  });

  it("gives staff no approval, edit or delete on someone else's event", () => {
    expect(buildDetail(raw, viewer, NOW)).toMatchObject({ canApprove: false, canDecline: false, canEdit: false, canDelete: false });
  });

  it("the creator can edit; the ministry lead can edit and delete; leadership approves", () => {
    expect(buildDetail(raw, { ...viewer, uid: "someone" }, NOW).canEdit).toBe(true);
    expect(buildDetail(raw, { ...viewer, leads: [YOUTH] }, NOW)).toMatchObject({ canEdit: true, canDelete: true });
    expect(buildDetail(raw, { ...viewer, leadership: true }, NOW)).toMatchObject({ canApprove: true, canDecline: true, canDelete: false });
    expect(buildDetail(raw, { ...viewer, leadership: true, admin: true }, NOW).canDelete).toBe(true);
  });

  it("a confirmed event can be declined but not approved again", () => {
    const confirmed = { ...raw, row: { ...raw.row, status: "confirmed" as const } };
    expect(buildDetail(confirmed, { ...viewer, leadership: true }, NOW)).toMatchObject({ canApprove: false, canDecline: true });
  });

  it("marks a confirmed public event as on the website, with its summary", () => {
    const publicRow = { ...raw.row, visibility: "public" as const, public_summary: "Worship and games." };
    expect(buildDetail({ ...raw, row: { ...publicRow, status: "confirmed" as const } }, viewer, NOW)).toMatchObject({
      onWebsite: true,
      visibilityLabel: "Public",
      publicSummary: "Worship and games.",
    });
    expect(buildDetail({ ...raw, row: publicRow }, viewer, NOW)).toMatchObject({ onWebsite: false, visibilityLabel: "Public" });
    expect(buildDetail(raw, viewer, NOW)).toMatchObject({ onWebsite: false, visibilityLabel: "All staff", publicSummary: null });
  });

  it("offers add-to-calendar links with the location and a link back to the portal", () => {
    const d = buildDetail({ ...raw, siteUrl: "https://kclcministries.org" }, viewer, NOW);
    expect(d.addToCalendar?.icsHref).toBe("/portal/calendar/e1/ics");
    const p = new URL(d.addToCalendar?.googleUrl ?? "").searchParams;
    expect(p.get("text")).toBe("(Proposed) Youth games night");
    expect(p.get("location")).toBe("Main church area");
    expect(p.get("details")).toBe("In the KCLC staff portal: https://kclcministries.org/portal/calendar/e1");
  });

  it("offers no add-to-calendar links for a declined event", () => {
    expect(buildDetail({ ...raw, row: { ...raw.row, status: "declined" as const } }, viewer, NOW).addToCalendar).toBeNull();
  });
});

describe("initialFields", () => {
  it("round-trips a stored timed event through the schema unchanged", () => {
    const fields = initialFields(row({ recurrence: "weekly", recurrence_until: "2027-06-30" }), { locationId: "", ministryId: "" });
    expect(fields).toMatchObject({ startDate: "2027-03-14", startTime: "19:00", endDate: "2027-03-14", endTime: "21:00" });
    const parsed = eventSchema.parse(fields);
    expect(parsed.startsAt.toISOString()).toBe("2027-03-14T23:00:00.000Z");
    expect(parsed.endsAt.toISOString()).toBe("2027-03-15T01:00:00.000Z");
  });

  it("shows an all-day event's last day, not the exclusive midnight", () => {
    const fields = initialFields(row({ all_day: true, starts_at: "2027-04-24T04:00:00Z", ends_at: "2027-04-26T04:00:00Z" }), { locationId: "", ministryId: "" });
    expect(fields).toMatchObject({ allDay: true, startDate: "2027-04-24", endDate: "2027-04-25", startTime: "", endTime: "" });
    expect(eventSchema.parse(fields).endsAt.toISOString()).toBe("2027-04-26T04:00:00.000Z");
  });

  it("starts a new event blank with the defaults", () => {
    expect(initialFields(null, { locationId: MAIN, ministryId: YOUTH })).toMatchObject({ title: "", locationId: MAIN, ministryId: YOUTH, visibility: "staff", publicSummary: "" });
  });

  it("keeps a public event public, with its summary", () => {
    const fields = initialFields({ ...row({ visibility: "public" }), public_summary: "Worship and games." }, { locationId: "", ministryId: "" });
    expect(fields).toMatchObject({ visibility: "public", publicSummary: "Worship and games." });
  });
});

describe("buildMonthScreen", () => {
  it("marks blackout dates in the grid and links neighbouring months", () => {
    const screen = buildMonthScreen(
      { events: [row()], ministries, locations, keyDates: [{ date: "2027-03-28", label: "Easter Sunday", is_blackout: true }, { date: "2027-05-01", label: "Off grid", is_blackout: true }], leadership: false },
      "2027-03",
      NOW,
    );
    expect(screen.blackouts).toEqual({ "2027-03-28": "Easter Sunday" });
    expect([screen.prevMonth, screen.label, screen.nextMonth]).toEqual(["2027-02", "March 2027", "2027-04"]);
    expect(screen.items).toHaveLength(1);
  });
});

describe("buildMonthScreen birthdays", () => {
  const leap = { id: "p-leap", fullName: "Leap Person", preferredName: null, month: 2, day: 29 };
  const raw = { events: [row({ starts_at: "2027-02-10T23:00:00Z", ends_at: "2027-02-11T01:00:00Z" })], ministries, locations, keyDates: [], leadership: false };

  it("celebrates a Feb 29 birthday on Feb 28 in 2027 and on Feb 29 in 2028", () => {
    const y2027 = buildMonthScreen({ ...raw, birthdays: [leap] }, "2027-02", NOW);
    expect(y2027.birthdays).toEqual([{ key: "birthday-p-leap-2027", date: "2027-02-28", title: "Happy Birthday, Leap Person" }]);
    const y2028 = buildMonthScreen({ ...raw, birthdays: [leap] }, "2028-02", NOW);
    expect(y2028.birthdays.map((b) => b.date)).toEqual(["2028-02-29"]);
  });

  it("keeps birthdays out of items and the priority counts, and carries no year of birth", () => {
    const screen = buildMonthScreen({ ...raw, birthdays: [{ ...leap, preferredName: "Sis. Monique", month: 2, day: 10 }] }, "2027-02", NOW);
    expect(screen.items.map((i) => i.title)).toEqual(["Youth games night"]);
    expect(countPriorities(screen.items, "2027-02")).toEqual(countPriorities(buildMonthScreen(raw, "2027-02", NOW).items, "2027-02"));
    expect(screen.birthdays).toEqual([{ key: "birthday-p-leap-2027", date: "2027-02-10", title: "Happy Birthday, Sis. Monique" }]);
    expect(Object.keys(screen.birthdays[0]).sort()).toEqual(["date", "key", "title"]);
  });

  it("covers the whole grid window, spill-over days included", () => {
    // March 2027's grid starts Sunday, February 28 and ends Saturday, April 3.
    const people = [
      { ...leap, id: "a", month: 2, day: 28 },
      { ...leap, id: "b", month: 4, day: 3 },
      { ...leap, id: "c", month: 4, day: 4 },
    ];
    const screen = buildMonthScreen({ ...raw, events: [], birthdays: people }, "2027-03", NOW);
    expect(screen.birthdays.map((b) => b.date)).toEqual(["2027-02-28", "2027-04-03"]);
  });

  it("guard: no birthday people means an empty list", () => {
    expect(buildMonthScreen(raw, "2027-02", NOW).birthdays ?? []).toEqual([]);
  });
});
