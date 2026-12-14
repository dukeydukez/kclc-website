import { describe, expect, it } from "vitest";
import { findBlackoutHits } from "./blackouts";
import { series } from "./test-fixtures";

const STAFF = "All-staff meeting (proposed)";
const keyDates = [
  { date: "2027-01-31", label: STAFF, isBlackout: true },
  { date: "2027-04-25", label: STAFF, isBlackout: true },
  { date: "2027-07-25", label: STAFF, isBlackout: true },
  { date: "2027-10-31", label: STAFF, isBlackout: true },
  { date: "2027-05-01", label: "Pastor's birthday", isBlackout: false },
];

describe("findBlackoutHits", () => {
  it("a weekly Saturday series crossing April 24/25, 2027 reports April 25's label", () => {
    // Saturdays 10 PM to Sunday 1 AM (EDT), from April 10, 2027.
    const lateSaturday = series({
      startsAt: new Date("2027-04-11T02:00:00Z"),
      endsAt: new Date("2027-04-11T05:00:00Z"),
      recurrence: "weekly",
      recurrenceUntil: "2027-05-31",
    });
    expect(findBlackoutHits(lateSaturday, keyDates)).toEqual([
      { date: "2027-04-25", label: STAFF },
    ]);
  });

  it("checks only the given window", () => {
    const lateSaturday = series({
      startsAt: new Date("2027-04-11T02:00:00Z"),
      endsAt: new Date("2027-04-11T05:00:00Z"),
      recurrence: "weekly",
    });
    const window = { from: new Date("2027-05-01T00:00:00Z"), to: new Date("2027-08-01T00:00:00Z") };
    expect(findBlackoutHits(lateSaturday, keyDates, window)).toEqual([
      { date: "2027-07-25", label: STAFF },
    ]);
  });

  it("without a window, checks every repeat up to the last blackout date", () => {
    const sundays = series({
      startsAt: new Date("2027-01-03T19:00:00Z"),
      endsAt: new Date("2027-01-03T21:00:00Z"),
      recurrence: "weekly",
    });
    expect(findBlackoutHits(sundays, keyDates).map((h) => h.date)).toEqual([
      "2027-01-31",
      "2027-04-25",
      "2027-07-25",
      "2027-10-31",
    ]);
  });

  it("ignores a key date that is not a blackout", () => {
    const saturday = series({
      startsAt: new Date("2027-05-01T14:00:00Z"),
      endsAt: new Date("2027-05-01T16:00:00Z"),
    });
    expect(findBlackoutHits(saturday, keyDates)).toEqual([]);
  });

  it("an occurrence ending at 00:00 Toronto on a blackout day is not a hit", () => {
    // Saturday April 24, 8 PM EDT to Sunday April 25, 00:00 EDT.
    const untilMidnight = series({
      startsAt: new Date("2027-04-25T00:00:00Z"),
      endsAt: new Date("2027-04-25T04:00:00Z"),
    });
    expect(findBlackoutHits(untilMidnight, keyDates)).toEqual([]);
  });

  it("an all-day event on January 30, 2027 does not touch January 31", () => {
    const allDay = series({
      startsAt: new Date("2027-01-30T05:00:00Z"),
      endsAt: new Date("2027-01-31T05:00:00Z"),
      allDay: true,
    });
    expect(findBlackoutHits(allDay, keyDates)).toEqual([]);
  });

  it("an all-day event on a blackout day is a hit", () => {
    const allDay = series({
      startsAt: new Date("2027-01-31T05:00:00Z"),
      endsAt: new Date("2027-02-01T05:00:00Z"),
      allDay: true,
    });
    expect(findBlackoutHits(allDay, keyDates)).toEqual([{ date: "2027-01-31", label: STAFF }]);
  });

  it("returns nothing when there are no blackouts", () => {
    expect(findBlackoutHits(series({ recurrence: "weekly" }), [])).toEqual([]);
  });
});
