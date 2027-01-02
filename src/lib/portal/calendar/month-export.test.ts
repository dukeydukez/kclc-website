import { describe, expect, it } from "vitest";
import {
  agendaDays,
  buildMonthExport,
  exportQuery,
  gridDayEvents,
  monthIcs,
  monthIcsFilename,
  monthWindow,
  parseExportFilters,
  parseExportMonth,
  runningEvents,
  spanLabel,
} from "./month-export";
import type { CalendarEventRow } from "./view";

const NOW = new Date("2027-01-01T15:00:00Z");
const MAIN = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const WORSHIP = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
const SITE = "https://kclcministries.org";

const row = (over: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: "e1",
  title: "Youth games night",
  notes: null,
  starts_at: "2027-01-15T00:00:00Z",
  ends_at: "2027-01-15T02:00:00Z",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: YOUTH,
  location_id: MAIN,
  support_teams: [],
  priority: null,
  owner_id: "p1",
  ...over,
});

const raw = (events: CalendarEventRow[], birthdays = [] as { id: string; fullName: string; preferredName: string | null; month: number; day: number }[]) => ({
  events,
  ministries: [
    { id: YOUTH, name: "Youth" },
    { id: WORSHIP, name: "Worship" },
  ],
  locations: [{ id: MAIN, name: "Main church area", bookable: true }],
  birthdays,
  siteUrl: SITE,
});

// Sundays 11:00 AM to 1:00 PM from December 6, 2026, with the roster in the notes.
const sundayService = row({
  id: "sun",
  title: "Sunday service",
  notes: "Worship: Team A\nUsher: Marcia",
  starts_at: "2026-12-06T16:00:00Z",
  ends_at: "2026-12-06T18:00:00Z",
  recurrence: "weekly",
  recurrence_until: "2027-06-30",
  ministry_id: WORSHIP,
});

describe("monthWindow", () => {
  it("runs from Toronto midnight on the 1st to Toronto midnight on the next 1st", () => {
    expect(monthWindow("2027-01")).toEqual({ from: new Date("2027-01-01T05:00:00Z"), to: new Date("2027-02-01T05:00:00Z") });
    // March 14 moves the clocks: April 1 starts at 04:00 UTC.
    expect(monthWindow("2027-03")).toEqual({ from: new Date("2027-03-01T05:00:00Z"), to: new Date("2027-04-01T04:00:00Z") });
  });
});

describe("parseExportMonth", () => {
  it("defaults to the current Toronto month when no month is given", () => {
    // 10 PM December 31 in Toronto.
    expect(parseExportMonth(undefined, new Date("2027-01-01T03:00:00Z"))).toBe("2026-12");
  });

  it("keeps a real month and refuses anything else", () => {
    expect(parseExportMonth("2027-01", NOW)).toBe("2027-01");
    for (const bad of ["2027-13", "2027-1", "junk", "1999-01", ["2027-01", "2027-02"]]) {
      expect(parseExportMonth(bad, NOW)).toBeNull();
    }
  });
});

describe("parseExportFilters", () => {
  it("keeps valid filters and drops the rest, declined included", () => {
    expect(parseExportFilters({ ministry: YOUTH, location: MAIN, team: "media", status: "proposed" })).toEqual({
      ministryId: YOUTH,
      locationId: MAIN,
      supportTeam: "media",
      status: "proposed",
    });
    expect(parseExportFilters({ ministry: "church-wide" })).toEqual({ ministryId: "church-wide" });
    expect(parseExportFilters({ ministry: "nope", location: "x", team: "bogus", status: "declined" })).toEqual({});
    expect(parseExportFilters({ ministry: [YOUTH, WORSHIP] })).toEqual({});
    // Seeded ids aren't always RFC 4122 versions; any hex UUID shape is kept.
    expect(parseExportFilters({ location: "00000000-0000-0000-0000-000000000001" })).toEqual({ locationId: "00000000-0000-0000-0000-000000000001" });
  });

  it("round-trips through exportQuery", () => {
    const q = exportQuery("2027-01", { ministryId: YOUTH, supportTeam: "media" });
    expect(q).toBe(`month=2027-01&ministry=${YOUTH}&team=media`);
    expect(exportQuery("2027-01", {}, "agenda")).toBe("view=agenda&month=2027-01");
    const params = Object.fromEntries(new URLSearchParams(q));
    expect(parseExportFilters(params)).toEqual({ ministryId: YOUTH, supportTeam: "media" });
    expect(exportQuery("2027-01", {})).toBe("month=2027-01");
  });
});

describe("buildMonthExport", () => {
  it("keeps events that overlap the month, including ones crossing midnight at either end", () => {
    const exp = buildMonthExport(
      raw([
        // 11 PM January 31 to 1 AM February 1.
        row({ id: "late", starts_at: "2027-02-01T04:00:00Z", ends_at: "2027-02-01T06:00:00Z" }),
        // 12:30 AM February 1: next month.
        row({ id: "feb", starts_at: "2027-02-01T05:30:00Z", ends_at: "2027-02-01T06:30:00Z" }),
        // 11 PM December 31 to 1 AM January 1: overlaps the month.
        row({ id: "nye", title: "Watch night", starts_at: "2027-01-01T04:00:00Z", ends_at: "2027-01-01T06:00:00Z" }),
        // Ends exactly at the month's first instant.
        row({ id: "dec", starts_at: "2027-01-01T03:00:00Z", ends_at: "2027-01-01T05:00:00Z" }),
      ]),
      "2027-01",
      {},
      NOW,
    );
    expect(exp.events.map((e) => e.eventId)).toEqual(["nye", "late"]);
    // Started in December: it prints on January 1, the month's first day.
    expect(exp.events[0].days).toEqual(["2027-01-01"]);
    expect(exp.events[1].days).toEqual(["2027-01-31"]);
    expect(exp.events[1].range).toBe("11 PM – 1 AM on February 1, 2027");
    expect(exp.events[0].range).toBe("December 31, 2026, 11 PM – 1 AM on January 1, 2027");
  });

  it("expands a weekly series that began before the month into its Sundays", () => {
    const exp = buildMonthExport(raw([sundayService]), "2027-01", {}, NOW);
    expect(exp.events.map((e) => e.days[0])).toEqual(["2027-01-03", "2027-01-10", "2027-01-17", "2027-01-24", "2027-01-31"]);
    expect(exp.events[0]).toMatchObject({
      time: "11:00 AM",
      range: "11 AM – 1 PM",
      ministryName: "Worship",
      locationName: "Main church area",
      notes: "Worship: Team A\nUsher: Marcia",
      url: `${SITE}/portal/calendar/sun`,
    });
  });

  it("leaves declined events out and keeps proposed and leadership-only ones, flagged", () => {
    const exp = buildMonthExport(
      raw([
        row({ id: "no", status: "declined" }),
        row({ id: "maybe", status: "proposed" }),
        row({ id: "lead", visibility: "leadership", starts_at: "2027-01-16T00:00:00Z", ends_at: "2027-01-16T01:00:00Z" }),
      ]),
      "2027-01",
      { status: "declined" } as never,
      NOW,
    );
    expect(exp.events.map((e) => [e.eventId, e.status, e.leadershipOnly])).toEqual([
      ["maybe", "proposed", false],
      ["lead", "confirmed", true],
    ]);
  });

  it("applies the ministry filter, with church-wide as its own choice", () => {
    const events = raw([sundayService, row(), row({ id: "cw", ministry_id: null, title: "Prayer" })]);
    expect(buildMonthExport(events, "2027-01", { ministryId: YOUTH }, NOW).events.map((e) => e.eventId)).toEqual(["e1"]);
    const cw = buildMonthExport(events, "2027-01", { ministryId: "church-wide" }, NOW).events;
    expect(cw.map((e) => [e.eventId, e.ministryName])).toEqual([["cw", "Church-wide"]]);
    expect(buildMonthExport(events, "2027-01", { ministryId: YOUTH, supportTeam: "media" }, NOW).filterLabels).toEqual(["Youth", "Media support"]);
    expect(buildMonthExport(events, "2027-01", { ministryId: "church-wide" }, NOW).filterLabels).toEqual(["Church-wide"]);
    expect(buildMonthExport(events, "2027-01", {}, NOW).filterLabels).toEqual([]);
  });

  it("includes this month's birthdays only, whatever the filters", () => {
    const people = [
      { id: "p1", fullName: "Marcia Brown", preferredName: null, month: 1, day: 15 },
      { id: "p2", fullName: "Dec Person", preferredName: null, month: 12, day: 31 },
      { id: "p3", fullName: "Feb Person", preferredName: null, month: 2, day: 1 },
    ];
    const exp = buildMonthExport(raw([], people), "2027-01", { ministryId: YOUTH }, NOW);
    expect(exp.birthdays).toEqual([{ key: "birthday-p1-2027", date: "2027-01-15", title: "Marcia Brown" }]);
  });

  it("carries the month's label and its Sunday-first grid", () => {
    const exp = buildMonthExport(raw([]), "2027-01", {}, NOW);
    expect(exp.label).toBe("January 2027");
    expect(exp.weeks).toHaveLength(6);
    expect(exp.weeks[0][0].date).toBe("2026-12-27");
  });
});

describe("day grouping", () => {
  const exp = buildMonthExport(
    raw(
      [
        sundayService,
        row({ id: "clean", title: "Cleaning", all_day: true, starts_at: "2027-01-03T05:00:00Z", ends_at: "2027-01-04T05:00:00Z" }),
        row({ id: "early", title: "Prayer", starts_at: "2027-01-03T12:00:00Z", ends_at: "2027-01-03T13:00:00Z" }),
      ],
      [{ id: "p1", fullName: "Marcia Brown", preferredName: null, month: 1, day: 20 }],
    ),
    "2027-01",
    {},
    NOW,
  );

  it("puts single-day all-day events first, then by start time, with short grid times", () => {
    const day = gridDayEvents(exp.events, "2027-01-03");
    expect(day.map((e) => e.title)).toEqual(["Cleaning", "Prayer", "Sunday service"]);
    expect(day.map((e) => e.gridTime)).toEqual(["All day", "7 AM", "11 AM"]);
  });

  it("lists every day with an event or a birthday, each event under its days", () => {
    const days = agendaDays(exp);
    expect(days.map((d) => d.date)).toEqual(["2027-01-03", "2027-01-10", "2027-01-17", "2027-01-20", "2027-01-24", "2027-01-31"]);
    expect(days[0].label).toBe("Sunday, January 3, 2027");
    expect(days[0].events.map((e) => e.title)).toEqual(["Cleaning", "Prayer", "Sunday service"]);
    expect(days[3].events).toEqual([]);
    expect(days[3].birthdays.map((b) => b.title)).toEqual(["Marcia Brown"]);
  });
});

describe("multi-day all-day events", () => {
  const exp = buildMonthExport(
    raw([
      // January 4 to 10 (the end is exclusive midnight on the 11th).
      row({ id: "fast", title: "Consecration Fast", ministry_id: null, all_day: true, starts_at: "2027-01-04T05:00:00Z", ends_at: "2027-01-11T05:00:00Z" }),
      // December 1, 2026 to March 31, 2027.
      row({ id: "warm", title: "Stay Warm drive", ministry_id: null, all_day: true, starts_at: "2026-12-01T05:00:00Z", ends_at: "2027-04-01T04:00:00Z" }),
      row({ id: "clean", title: "Cleaning", all_day: true, starts_at: "2027-01-09T05:00:00Z", ends_at: "2027-01-10T05:00:00Z" }),
    ]),
    "2027-01",
    {},
    NOW,
  );

  it("stay out of the grid's cells; single-day all-day events stay in", () => {
    expect(gridDayEvents(exp.events, "2027-01-05")).toEqual([]);
    expect(gridDayEvents(exp.events, "2027-01-09").map((e) => e.title)).toEqual(["Cleaning"]);
  });

  it("are listed once in the running band with their whole range", () => {
    expect(runningEvents(exp).map((e) => `${e.title} · ${e.span}`)).toEqual([
      "Stay Warm drive · December 1, 2026 – March 31, 2027",
      "Consecration Fast · January 4 – 10",
    ]);
  });

  it("print once in the agenda, on their first day inside the month, with the range as the time", () => {
    const days = agendaDays(exp);
    expect(days.map((d) => [d.date, d.events.map((e) => e.title)])).toEqual([
      ["2027-01-01", ["Stay Warm drive"]],
      ["2027-01-04", ["Consecration Fast"]],
      ["2027-01-09", ["Cleaning"]],
    ]);
    expect(days[1].events[0].range).toBe("January 4 – 10");
    expect(days[2].events[0].range).toBe("All day");
  });

  it("still go in the .ics file as one entry each", () => {
    const ics = monthIcs(exp, NOW);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270104\r\nDTEND;VALUE=DATE:20270111");
    expect(ics.match(/SUMMARY:Consecration Fast/g)).toHaveLength(1);
  });
});

describe("events carried in from last month", () => {
  it("show as 'From Dec 31' in the grid, first in their cell, and keep their full range in the agenda", () => {
    const exp = buildMonthExport(
      raw([
        // 10 PM December 31 to 12:10 AM January 1.
        row({ id: "watch", title: "Watchnight Service", starts_at: "2027-01-01T03:00:00Z", ends_at: "2027-01-01T05:10:00Z" }),
        row({ id: "clean", title: "Cleaning", all_day: true, starts_at: "2027-01-01T05:00:00Z", ends_at: "2027-01-02T05:00:00Z" }),
        row({ id: "pray", title: "Morning prayer", starts_at: "2027-01-01T11:00:00Z", ends_at: "2027-01-01T12:00:00Z" }),
      ]),
      "2027-01",
      {},
      NOW,
    );
    const cell = gridDayEvents(exp.events, "2027-01-01");
    expect(cell.map((e) => [e.title, e.gridTime, e.carriedIn])).toEqual([
      ["Watchnight Service", "From Dec 31", true],
      ["Cleaning", "All day", false],
      ["Morning prayer", "6 AM", false],
    ]);
    expect(cell[0].range).toBe("December 31, 2026, 10 PM – 12:10 AM on January 1, 2027");
  });
});

describe("daylight saving", () => {
  it("keeps a weekly 7 PM repeat at 7 PM across the March 14, 2027 change", () => {
    const weekly = row({ id: "wk", title: "Bible study", starts_at: "2027-03-03T00:00:00Z", ends_at: "2027-03-03T01:00:00Z", recurrence: "weekly", recurrence_until: "2027-03-31" });
    const exp = buildMonthExport(raw([weekly]), "2027-03", {}, NOW);
    expect(exp.events.map((e) => [e.days[0], e.gridTime, e.startsAt])).toEqual([
      ["2027-03-02", "7 PM", "2027-03-03T00:00:00.000Z"],
      ["2027-03-09", "7 PM", "2027-03-10T00:00:00.000Z"],
      // Daylight time from here on: 7 PM is 23:00 UTC.
      ["2027-03-16", "7 PM", "2027-03-16T23:00:00.000Z"],
      ["2027-03-23", "7 PM", "2027-03-23T23:00:00.000Z"],
      ["2027-03-30", "7 PM", "2027-03-30T23:00:00.000Z"],
    ]);
    const ics = monthIcs(exp, NOW);
    expect(ics).toContain("DTSTART;TZID=America/Toronto:20270316T190000");
    expect(ics).toContain("DTEND;TZID=America/Toronto:20270316T200000");
  });

  it("keeps an all-day event on November 7, 2027 (the fall-back day) to one date", () => {
    // Toronto midnight November 7 is 04:00 UTC (EDT); midnight November 8 is 05:00 UTC (EST).
    const day = row({ id: "nov", title: "Cleaning", all_day: true, starts_at: "2027-11-07T04:00:00Z", ends_at: "2027-11-08T05:00:00Z" });
    const exp = buildMonthExport(raw([day]), "2027-11", {}, NOW);
    expect(exp.events.map((e) => [e.days, e.multiDay])).toEqual([[["2027-11-07"], false]]);
    const ics = monthIcs(exp, NOW);
    expect(ics).toContain("DTSTART;VALUE=DATE:20271107\r\nDTEND;VALUE=DATE:20271108");
  });
});

describe("spanLabel", () => {
  it("shows the year only when the range leaves it", () => {
    expect(spanLabel("2027-01-04", "2027-01-10")).toBe("January 4 – 10");
    expect(spanLabel("2027-01-30", "2027-02-02")).toBe("January 30 – February 2");
    expect(spanLabel("2026-12-01", "2027-03-31")).toBe("December 1, 2026 – March 31, 2027");
    expect(spanLabel("2027-01-09", "2027-01-09")).toBe("January 9, 2027");
  });
});

describe("monthIcs", () => {
  const exp = buildMonthExport(
    raw([sundayService, row({ id: "maybe", status: "proposed", notes: "Bring games; snacks, too" })], [
      { id: "p1", fullName: "Marcia Brown", preferredName: null, month: 1, day: 15 },
    ]),
    "2027-01",
    {},
    NOW,
  );
  const ics = monthIcs(exp, NOW);
  const unfolded = ics.replace(/\r\n /g, "");

  it("writes one VEVENT per occurrence plus birthdays, with the feed's UIDs", () => {
    expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(7);
    expect(unfolded).toContain("UID:sun-20270103T160000Z@kclcministries.org");
    expect(unfolded).toContain("UID:birthday-p1-2027@kclcministries.org");
    expect(unfolded).toContain("SUMMARY:Happy Birthday\\, Marcia Brown");
    expect(unfolded).toContain("DTSTART;TZID=America/Toronto:20270103T110000");
  });

  it("keeps UIDs stable between downloads", () => {
    const uids = (text: string) => text.match(/^UID:.*$/gm);
    expect(uids(monthIcs(exp, new Date("2027-01-20T12:00:00Z")))).toEqual(uids(ics));
  });

  it("carries notes, location, the portal link and the proposed prefix", () => {
    expect(unfolded).toContain("SUMMARY:(Proposed) Youth games night");
    expect(unfolded).toContain("DESCRIPTION:Bring games\\; snacks\\, too");
    expect(unfolded).toContain("DESCRIPTION:Worship: Team A\\nUsher: Marcia");
    expect(unfolded).toContain("LOCATION:Main church area");
    expect(unfolded).toContain(`URL:${SITE}/portal/calendar/maybe`);
  });

  it("is a file to import, not a subscription", () => {
    for (const header of ["X-WR-CALNAME", "REFRESH-INTERVAL", "X-PUBLISHED-TTL"]) expect(unfolded).not.toContain(header);
    expect(unfolded).toContain("X-WR-TIMEZONE:America/Toronto");
  });

  it("marks leadership-only events, since a file can be forwarded", () => {
    const lead = monthIcs(buildMonthExport(raw([row({ id: "elders", title: "Elders meeting", visibility: "leadership" })]), "2027-01", {}, NOW), NOW).replace(/\r\n /g, "");
    expect(lead).toContain("SUMMARY:[Leadership only] Elders meeting");
    expect(lead).toContain("CLASS:CONFIDENTIAL");
    expect(unfolded).not.toContain("CLASS:CONFIDENTIAL");
  });

  it("names the file by month", () => {
    expect(monthIcsFilename("2027-01")).toBe("kclc-calendar-2027-01.ics");
  });
});
