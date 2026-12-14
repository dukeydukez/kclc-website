import { describe, expect, it } from "vitest";
import {
  type PublicCalendarRow,
  dateLine,
  groupByMonth,
  parsePublicCalendarRows,
  publicOccurrences,
  publicWindow,
  splitWeekly,
  startOfTodayToronto,
} from "./view";

const iso = (d: Date) => d.toISOString();

function row(over: Partial<PublicCalendarRow> = {}): PublicCalendarRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Carol service",
    publicSummary: "Join us for carols.",
    startsAt: new Date("2027-01-10T15:00:00Z"),
    endsAt: new Date("2027-01-10T17:00:00Z"),
    allDay: false,
    recurrence: "none",
    recurrenceUntil: null,
    locationName: "Main church area",
    ministryName: "Youth",
    ...over,
  };
}

/** Occurrences visible at `now`, over the page's own window. */
function visibleAt(rows: PublicCalendarRow[], now: Date) {
  const { from, to } = publicWindow(now, 90);
  return publicOccurrences(rows, from, to);
}

describe("startOfTodayToronto", () => {
  it("is 05:00Z in winter (EST)", () => {
    expect(iso(startOfTodayToronto(new Date("2027-01-15T20:00:00Z")))).toBe("2027-01-15T05:00:00.000Z");
  });

  it("is 04:00Z in summer (EDT)", () => {
    expect(iso(startOfTodayToronto(new Date("2027-07-15T20:00:00Z")))).toBe("2027-07-15T04:00:00.000Z");
  });

  it("late evening in Toronto is still today there, though UTC has rolled over", () => {
    // 11:30 PM EST January 15 is 04:30Z January 16.
    expect(iso(startOfTodayToronto(new Date("2027-01-16T04:30:00Z")))).toBe("2027-01-15T05:00:00.000Z");
  });
});

describe("publicWindow", () => {
  it("runs from Toronto midnight today to 90 days after it", () => {
    const { from, to } = publicWindow(new Date("2027-01-15T20:00:00Z"), 90);
    expect(iso(from)).toBe("2027-01-15T05:00:00.000Z");
    expect(to.getTime() - from.getTime()).toBe(90 * 24 * 60 * 60 * 1000);
  });
});

describe("publicOccurrences", () => {
  it("a weekly public series expands to every Sunday in a 90-day window", () => {
    // Sunday January 3, 2027, 10:00 AM EST, repeating with no end.
    const weekly = row({
      title: "Sunday worship",
      startsAt: new Date("2027-01-03T15:00:00Z"),
      endsAt: new Date("2027-01-03T17:00:00Z"),
      recurrence: "weekly",
    });
    const from = new Date("2027-01-01T05:00:00Z");
    const to = new Date(from.getTime() + 90 * 24 * 60 * 60 * 1000); // April 1, 2027
    const got = publicOccurrences([weekly], from, to);
    // January 3 to March 28: 13 Sundays, and 10:00 AM holds across the March change.
    expect(got).toHaveLength(13);
    expect(got.map((o) => new Date(o.startsAt).getUTCDay())).toEqual(Array(13).fill(0));
    expect(iso(got[0].startsAt)).toBe("2027-01-03T15:00:00.000Z");
    expect(iso(got[12].startsAt)).toBe("2027-03-28T14:00:00.000Z");
  });

  it("PublicOccurrence keys are exactly id, title, summary, startsAt, endsAt, allDay, location, ministry", () => {
    const [o] = publicOccurrences([row()], new Date("2027-01-01T05:00:00Z"), new Date("2027-02-01T05:00:00Z"));
    expect(Object.keys(o).sort()).toEqual(
      ["id", "title", "summary", "startsAt", "endsAt", "allDay", "location", "ministry"].sort(),
    );
    expect(o).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      title: "Carol service",
      summary: "Join us for carols.",
      startsAt: new Date("2027-01-10T15:00:00Z"),
      endsAt: new Date("2027-01-10T17:00:00Z"),
      allDay: false,
      location: "Main church area",
      ministry: "Youth",
    });
  });

  it("sorts by start time across series and one-off events", () => {
    const later = row({ id: "b", title: "Later", startsAt: new Date("2027-01-12T15:00:00Z"), endsAt: new Date("2027-01-12T16:00:00Z") });
    const weekly = row({
      id: "a",
      title: "Weekly",
      startsAt: new Date("2027-01-04T15:00:00Z"),
      endsAt: new Date("2027-01-04T16:00:00Z"),
      recurrence: "weekly",
      recurrenceUntil: "2027-01-18",
    });
    const got = publicOccurrences([later, weekly], new Date("2027-01-01T05:00:00Z"), new Date("2027-02-01T05:00:00Z"));
    expect(got.map((o) => o.title)).toEqual(["Weekly", "Weekly", "Later", "Weekly"]);
  });
});

describe("the midnight rule: an event stays listed until midnight Toronto on the day it ends", () => {
  // 7:00 to 9:00 PM EST on Friday January 15, 2027 (00:00Z to 02:00Z January 16).
  const evening = row({ startsAt: new Date("2027-01-16T00:00:00Z"), endsAt: new Date("2027-01-16T02:00:00Z") });

  it("an event that ended at 9 PM tonight is still shown at 11:59 PM (EST)", () => {
    expect(visibleAt([evening], new Date("2027-01-16T04:59:00Z"))).toHaveLength(1);
  });

  it("and is gone at 12:00 AM (EST)", () => {
    expect(visibleAt([evening], new Date("2027-01-16T05:00:00Z"))).toHaveLength(0);
  });

  it("the same rule holds in daylight time (EDT)", () => {
    // 7:00 to 9:00 PM EDT on Thursday July 15, 2027 (23:00Z to 01:00Z).
    const summer = row({ startsAt: new Date("2027-07-15T23:00:00Z"), endsAt: new Date("2027-07-16T01:00:00Z") });
    expect(visibleAt([summer], new Date("2027-07-16T03:59:00Z"))).toHaveLength(1);
    expect(visibleAt([summer], new Date("2027-07-16T04:00:00Z"))).toHaveLength(0);
  });

  it("a multi-day event stays up through its last day, then goes", () => {
    // Friday January 15, 7 PM to Sunday January 17, 1 PM EST.
    const retreat = row({ startsAt: new Date("2027-01-16T00:00:00Z"), endsAt: new Date("2027-01-17T18:00:00Z") });
    expect(visibleAt([retreat], new Date("2027-01-16T12:00:00Z"))).toHaveLength(1); // Saturday
    expect(visibleAt([retreat], new Date("2027-01-18T04:59:00Z"))).toHaveLength(1); // Sunday 11:59 PM
    expect(visibleAt([retreat], new Date("2027-01-18T05:00:00Z"))).toHaveLength(0); // Monday
  });

  it("an all-day event ends at its own midnight, not a day later", () => {
    // All day Saturday January 16 (stored midnight to midnight, end exclusive).
    const allDay = row({ allDay: true, startsAt: new Date("2027-01-16T05:00:00Z"), endsAt: new Date("2027-01-17T05:00:00Z") });
    expect(visibleAt([allDay], new Date("2027-01-17T04:59:00Z"))).toHaveLength(1);
    expect(visibleAt([allDay], new Date("2027-01-17T05:00:00Z"))).toHaveLength(0);
  });
});

describe("groupByMonth", () => {
  it("an 11:30 PM January 31, 2027 event groups under January 2027", () => {
    // 11:30 PM EST January 31 is 04:30Z February 1.
    const late = row({ startsAt: new Date("2027-02-01T04:30:00Z"), endsAt: new Date("2027-02-01T05:00:00Z") });
    const feb = row({ id: "f", startsAt: new Date("2027-02-07T15:00:00Z"), endsAt: new Date("2027-02-07T17:00:00Z") });
    const items = publicOccurrences([late, feb], new Date("2027-01-01T05:00:00Z"), new Date("2027-03-01T05:00:00Z"));
    expect(groupByMonth(items).map((g) => [g.month, g.items.length])).toEqual([
      ["January 2027", 1],
      ["February 2027", 1],
    ]);
  });

  it("is empty for no events", () => {
    expect(groupByMonth([])).toEqual([]);
  });
});

describe("parsePublicCalendarRows", () => {
  it("camel-cases the ten columns and turns timestamps into dates", () => {
    const [r] = parsePublicCalendarRows([
      {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Carol service",
        public_summary: null,
        starts_at: "2027-01-10T15:00:00+00:00",
        ends_at: "2027-01-10T17:00:00+00:00",
        all_day: false,
        recurrence: "weekly",
        recurrence_until: "2027-02-28",
        location_name: null,
        ministry_name: null,
      },
    ]);
    expect(r).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      title: "Carol service",
      publicSummary: null,
      startsAt: new Date("2027-01-10T15:00:00Z"),
      endsAt: new Date("2027-01-10T17:00:00Z"),
      allDay: false,
      recurrence: "weekly",
      recurrenceUntil: "2027-02-28",
      locationName: null,
      ministryName: null,
    });
  });

  it("rejects a row that isn't the function's shape", () => {
    expect(() => parsePublicCalendarRows([{ id: "x" }])).toThrow();
  });
});

describe("splitWeekly", () => {
  const now = new Date("2027-01-04T15:00:00Z"); // Monday, January 4, 2027
  const sundays = row({
    id: "w1",
    title: "Sunday worship",
    startsAt: new Date("2027-01-10T15:00:00Z"),
    endsAt: new Date("2027-01-10T17:00:00Z"),
    recurrence: "weekly",
    ministryName: null,
  });
  const study = row({
    id: "w2",
    title: "Bible study",
    startsAt: new Date("2027-01-06T00:00:00Z"), // Tuesday 7:00 PM Toronto
    endsAt: new Date("2027-01-06T01:00:00Z"),
    recurrence: "weekly",
    locationName: "Online",
    ministryName: null,
  });
  const once = row({ id: "o1", title: "Community food drive", startsAt: new Date("2027-01-23T05:00:00Z"), endsAt: new Date("2027-01-24T05:00:00Z"), allDay: true });

  it("lists a weekly series once, with its weekday and Toronto start time, Sunday first", () => {
    const { weekly } = splitWeekly(visibleAt([study, sundays, once], now));
    expect(weekly.map((s) => `${s.when} · ${s.title}`)).toEqual(["Sundays, 10:00 AM · Sunday worship", "Tuesdays, 7:00 PM · Bible study"]);
    expect(weekly[1].location).toBe("Online");
  });

  it("keeps only the one-off events in the dated list", () => {
    const { dated } = splitWeekly(visibleAt([study, sundays, once], now));
    expect(dated.map((o) => o.title)).toEqual(["Community food drive"]);
  });

  it("needs three or more matching occurrences in the window to call it a series", () => {
    const twice = [
      { ...visibleAt([once], now)[0], title: "Choir practice", allDay: false, startsAt: new Date("2027-01-07T23:00:00Z"), endsAt: new Date("2027-01-08T00:00:00Z") },
      { ...visibleAt([once], now)[0], title: "Choir practice", allDay: false, startsAt: new Date("2027-01-14T23:00:00Z"), endsAt: new Date("2027-01-15T00:00:00Z") },
    ];
    expect(splitWeekly(twice).weekly).toEqual([]);
    const third = { ...twice[0], startsAt: new Date("2027-01-21T23:00:00Z"), endsAt: new Date("2027-01-22T00:00:00Z") };
    expect(splitWeekly([...twice, third]).weekly.map((s) => s.when)).toEqual(["Thursdays, 6:00 PM"]);
  });

  it("treats the same title on another weekday or at another time as a different event", () => {
    const base = visibleAt([sundays], now);
    const moved = { ...base[0], startsAt: new Date(base[0].startsAt.getTime() + 60 * 60 * 1000) };
    const { weekly, dated } = splitWeekly([...base.slice(1), moved].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()));
    expect(weekly).toHaveLength(1);
    expect(dated).toEqual([moved]);
  });

  it("reads the weekday and time in Toronto, across daylight saving", () => {
    const spring = row({ id: "w3", title: "Sunday worship", startsAt: new Date("2027-03-07T15:00:00Z"), endsAt: new Date("2027-03-07T17:00:00Z"), recurrence: "weekly" });
    const { weekly, dated } = splitWeekly(visibleAt([spring], new Date("2027-03-01T15:00:00Z")));
    expect(weekly.map((s) => s.when)).toEqual(["Sundays, 10:00 AM"]);
    expect(dated).toEqual([]);
  });

  it("is empty both ways for no events", () => {
    expect(splitWeekly([])).toEqual({ weekly: [], dated: [] });
  });
});

describe("dateLine", () => {
  it("drops the year, since the month heading carries it", () => {
    const o = visibleAt([row()], new Date("2027-01-04T15:00:00Z"))[0];
    expect(dateLine(o)).toBe("Sunday, January 10, 10:00 AM – 12:00 PM");
    const day = { ...o, allDay: true, startsAt: new Date("2027-01-23T05:00:00Z"), endsAt: new Date("2027-01-25T05:00:00Z") };
    expect(dateLine(day)).toBe("Saturday, January 23 – Sunday, January 24");
  });
});
