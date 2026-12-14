import { describe, expect, it } from "vitest";
import {
  type CalendarEventRow,
  type CalendarItem,
  buildItems,
  describeRepeat,
  seriesWindow,
  filterItems,
  gridWindow,
  monthGrid,
  monthLabel,
  parseMonth,
  shiftMonth,
} from "./view";

const NOW = new Date("2027-03-01T15:00:00Z"); // Monday, March 1, 2027, 10 AM Toronto

const row = (over: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: "e1",
  title: "Prayer meeting",
  notes: null,
  starts_at: "2027-03-14T23:00:00Z",
  ends_at: "2027-03-15T00:30:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: "youth",
  location_id: "main",
  support_teams: [],
  priority: null,
  owner_id: "p1",
  ...over,
});

const lookups = {
  ministries: new Map([["youth", "Youth"]]),
  locations: new Map([["main", { name: "Main church area", bookable: true }]]),
};

describe("parseMonth", () => {
  it("accepts YYYY-MM and falls back to the current Toronto month", () => {
    expect(parseMonth("2027-03", NOW)).toBe("2027-03");
    expect(parseMonth("2027-13", NOW)).toBe("2027-03");
    expect(parseMonth(undefined, new Date("2027-01-01T03:00:00Z"))).toBe("2026-12"); // 10 PM Dec 31 in Toronto
    expect(parseMonth("1999-01", NOW)).toBe("2027-03");
  });

  it("shifts across year ends", () => {
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2027-12", 1)).toBe("2028-01");
  });

  it("labels the month", () => {
    expect(monthLabel("2027-03")).toBe("March 2027");
  });
});

describe("monthGrid", () => {
  it("starts on the Sunday on or before the 1st and fills whole weeks", () => {
    const weeks = monthGrid("2027-03", NOW);
    expect(weeks[0][0].date).toBe("2027-02-28");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.at(-1)?.at(-1)?.date).toBe("2027-04-03");
    expect(weeks[0][1]).toMatchObject({ date: "2027-03-01", inMonth: true, isToday: true });
    expect(weeks[0][0].inMonth).toBe(false);
  });

  it("gives every day its full spoken label", () => {
    const day = monthGrid("2027-03", NOW).flat().find((d) => d.date === "2027-03-14");
    expect(day?.label).toBe("Sunday, March 14, 2027");
  });
});

describe("gridWindow", () => {
  it("runs Toronto midnight to Toronto midnight around the grid", () => {
    const w = gridWindow("2027-03");
    expect(w.from.toISOString()).toBe("2027-02-28T05:00:00.000Z");
    expect(w.to.toISOString()).toBe("2027-04-04T04:00:00.000Z");
  });
});

describe("buildItems", () => {
  it("shows 7:00 PM on March 14, 2027 and places it on that Toronto day", () => {
    const [item] = buildItems([row()], gridWindow("2027-03"), lookups, NOW);
    expect(item.time).toBe("7:00 PM");
    expect(item.dayKeys).toEqual(["2027-03-14"]);
    expect(item.when).toBe("Sunday, March 14, 2027, 7:00 PM – 8:30 PM");
    expect(item.ministryName).toBe("Youth");
    expect(item.locationName).toBe("Main church area");
  });

  it("an 11:30 PM event on January 31, 2027 sits on January 31", () => {
    const [item] = buildItems(
      [row({ starts_at: "2027-02-01T04:30:00Z", ends_at: "2027-02-01T05:30:00Z" })],
      gridWindow("2027-01"),
      lookups,
      NOW,
    );
    expect(item.dayKeys).toEqual(["2027-01-31"]);
  });

  it("expands repeats and puts multi-day all-day events on every day they cover", () => {
    const items = buildItems(
      [
        row({ id: "w", recurrence: "weekly", starts_at: "2027-03-02T00:00:00Z", ends_at: "2027-03-02T01:00:00Z" }),
        row({ id: "retreat", all_day: true, starts_at: "2027-03-19T04:00:00Z", ends_at: "2027-03-21T04:00:00Z" }),
      ],
      gridWindow("2027-03"),
      lookups,
      NOW,
    );
    expect(items.filter((i) => i.eventId === "w").map((i) => i.dayKeys[0])).toEqual([
      "2027-03-01",
      "2027-03-08",
      "2027-03-15",
      "2027-03-22",
      "2027-03-29",
    ]);
    const retreat = items.find((i) => i.eventId === "retreat");
    expect(retreat?.dayKeys).toEqual(["2027-03-19", "2027-03-20"]);
    expect(retreat?.time).toBe("All day");
  });

  it("flags lead time for Media or Events support under 21 days out", () => {
    const items = buildItems(
      [row({ id: "soon", support_teams: ["media"], starts_at: "2027-03-10T23:00:00Z", ends_at: "2027-03-11T00:00:00Z" }), row({ id: "later", support_teams: ["media"], starts_at: "2027-03-30T23:00:00Z", ends_at: "2027-03-31T00:00:00Z" })],
      gridWindow("2027-03"),
      lookups,
      NOW,
    );
    expect(items.map((i) => [i.eventId, i.leadTime])).toEqual([
      ["soon", true],
      ["later", false],
    ]);
  });

  it("names church-wide events and falls back gracefully on unknown lookups", () => {
    const [item] = buildItems([row({ ministry_id: null, location_id: null })], gridWindow("2027-03"), lookups, NOW);
    expect(item.ministryName).toBe("Church-wide");
    expect(item.locationName).toBeNull();
  });
});

describe("filterItems", () => {
  const items = buildItems(
    [
      row({ id: "a", support_teams: ["media"] }),
      row({ id: "b", ministry_id: "worship", status: "proposed", location_id: "online" }),
      row({ id: "c", status: "declined" }),
    ],
    gridWindow("2027-03"),
    lookups,
    NOW,
  );
  const ids = (list: CalendarItem[]) => list.map((i) => i.eventId);

  it("hides declined unless that status is chosen", () => {
    expect(ids(filterItems(items, {}))).toEqual(["a", "b"]);
    expect(ids(filterItems(items, { status: "declined" }))).toEqual(["c"]);
  });

  it("filters by ministry, location, support team and status", () => {
    expect(ids(filterItems(items, { ministryId: "worship" }))).toEqual(["b"]);
    expect(ids(filterItems(items, { locationId: "main" }))).toEqual(["a"]);
    expect(ids(filterItems(items, { supportTeam: "media" }))).toEqual(["a"]);
    expect(ids(filterItems(items, { status: "proposed" }))).toEqual(["b"]);
    expect(ids(filterItems(items, { ministryId: "church-wide" }))).toEqual([]);
  });
});

describe("seriesWindow", () => {
  it("a one-off covers its own times", () => {
    const w = seriesWindow({ startsAt: new Date("2027-03-14T23:00:00Z"), endsAt: new Date("2027-03-15T01:00:00Z"), recurrence: "none", recurrenceUntil: null });
    expect([w.from.toISOString(), w.to.toISOString()]).toEqual(["2027-03-14T23:00:00.000Z", "2027-03-15T01:00:00.000Z"]);
  });

  it("a repeat runs to the end of the last repeat day plus the event's length", () => {
    const w = seriesWindow({ startsAt: new Date("2027-03-14T23:00:00Z"), endsAt: new Date("2027-03-15T01:00:00Z"), recurrence: "weekly", recurrenceUntil: "2027-06-30" });
    expect(w.to.toISOString()).toBe("2027-07-01T06:00:00.000Z");
  });
});

describe("describeRepeat", () => {
  it("reads naturally", () => {
    expect(describeRepeat("weekly", "2027-06-30")).toBe("Repeats weekly until June 30, 2027");
    expect(describeRepeat("monthly", null)).toBe("Repeats monthly");
    expect(describeRepeat("none", null)).toBeNull();
  });
});
