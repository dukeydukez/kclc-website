import { describe, expect, it } from "vitest";
import { MAX_OCCURRENCES, expandOccurrences } from "./occurrences";
import { formatTorontoRange } from "./format";
import { series } from "./test-fixtures";

const iso = (d: Date) => d.toISOString();
/** The occurrences alone, for tests that never reach the cap. */
const occ = (...args: Parameters<typeof expandOccurrences>) => expandOccurrences(...args).occurrences;

describe("expandOccurrences", () => {
  it("weekly 7 PM series shows 7 PM Toronto on March 7 and March 14, 2027 (daylight saving)", () => {
    // 7:00 PM EST on March 7 is 00:00Z March 8; 7:00 PM EDT on March 14 is 23:00Z.
    const weekly = series({
      startsAt: new Date("2027-03-08T00:00:00Z"),
      endsAt: new Date("2027-03-08T01:30:00Z"),
      recurrence: "weekly",
    });
    const got = occ(
      weekly,
      new Date("2027-03-01T00:00:00Z"),
      new Date("2027-03-16T00:00:00Z"),
    );
    expect(got.map((o) => [iso(o.startsAt), iso(o.endsAt)])).toEqual([
      ["2027-03-08T00:00:00.000Z", "2027-03-08T01:30:00.000Z"],
      ["2027-03-14T23:00:00.000Z", "2027-03-15T00:30:00.000Z"],
    ]);
    expect(got.map((o) => formatTorontoRange(o.startsAt, o.endsAt, false))).toEqual([
      "Sunday, March 7, 2027, 7:00 PM – 8:30 PM",
      "Sunday, March 14, 2027, 7:00 PM – 8:30 PM",
    ]);
  });

  it("weekly series keeps 7 PM after daylight saving ends in November", () => {
    const weekly = series({
      startsAt: new Date("2027-10-31T23:00:00Z"), // Sunday Oct 31, 7 PM EDT
      endsAt: new Date("2027-11-01T00:00:00Z"),
      recurrence: "weekly",
    });
    const got = occ(
      weekly,
      new Date("2027-10-30T00:00:00Z"),
      new Date("2027-11-10T00:00:00Z"),
    );
    // Nov 7, 7 PM EST is 00:00Z Nov 8.
    expect(got.map((o) => iso(o.startsAt))).toEqual([
      "2027-10-31T23:00:00.000Z",
      "2027-11-08T00:00:00.000Z",
    ]);
  });

  it("monthly on the 31st skips months without a 31st", () => {
    const monthly = series({
      startsAt: new Date("2027-01-31T15:00:00Z"), // 10 AM EST
      endsAt: new Date("2027-01-31T16:00:00Z"),
      recurrence: "monthly",
    });
    const got = occ(
      monthly,
      new Date("2027-01-01T00:00:00Z"),
      new Date("2027-07-01T00:00:00Z"),
    );
    // March 31 and May 31 are in daylight time: 10 AM EDT is 14:00Z.
    expect(got.map((o) => iso(o.startsAt))).toEqual([
      "2027-01-31T15:00:00.000Z",
      "2027-03-31T14:00:00.000Z",
      "2027-05-31T14:00:00.000Z",
    ]);
  });

  it("stops at recurrenceUntil, inclusive of that Toronto day", () => {
    const weekly = series({
      startsAt: new Date("2027-03-08T00:00:00Z"), // Sunday March 7, 7 PM EST
      endsAt: new Date("2027-03-08T01:00:00Z"),
      recurrence: "weekly",
      recurrenceUntil: "2027-03-21",
    });
    const got = occ(
      weekly,
      new Date("2027-01-01T00:00:00Z"),
      new Date("2027-12-31T00:00:00Z"),
    );
    // March 21, 7 PM EDT is 23:00Z, still March 21 in Toronto.
    expect(got.map((o) => iso(o.startsAt))).toEqual([
      "2027-03-08T00:00:00.000Z",
      "2027-03-14T23:00:00.000Z",
      "2027-03-21T23:00:00.000Z",
    ]);
  });

  it("never returns occurrences outside [from, to)", () => {
    const weekly = series({
      startsAt: new Date("2027-01-03T19:00:00Z"),
      endsAt: new Date("2027-01-03T21:00:00Z"),
      recurrence: "weekly",
    });
    const from = new Date("2027-01-10T21:00:00Z"); // exactly when Jan 10's ends
    const to = new Date("2027-01-24T19:00:00Z"); // exactly when Jan 24's starts
    const got = occ(weekly, from, to);
    expect(got.map((o) => iso(o.startsAt))).toEqual(["2027-01-17T19:00:00.000Z"]);
    for (const o of got) {
      expect(o.endsAt.getTime()).toBeGreaterThan(from.getTime());
      expect(o.startsAt.getTime()).toBeLessThan(to.getTime());
    }
  });

  it("caps at 500 occurrences", () => {
    const weekly = series({
      startsAt: new Date("2027-01-03T19:00:00Z"),
      endsAt: new Date("2027-01-03T20:00:00Z"),
      recurrence: "weekly",
    });
    const got = occ(
      weekly,
      new Date("2027-01-01T00:00:00Z"),
      new Date("2047-01-01T00:00:00Z"),
    );
    expect(MAX_OCCURRENCES).toBe(500);
    expect(got).toHaveLength(500);
  });

  it("says when it stopped at the cap, and not otherwise", () => {
    const weekly = series({
      startsAt: new Date("2027-01-03T19:00:00Z"),
      endsAt: new Date("2027-01-03T20:00:00Z"),
      recurrence: "weekly",
    });
    const capped = expandOccurrences(weekly, new Date("2027-01-01T00:00:00Z"), new Date("2047-01-01T00:00:00Z"));
    expect(capped.truncated).toBe(true);
    const yearOnly = expandOccurrences(weekly, new Date("2027-01-01T00:00:00Z"), new Date("2028-01-01T00:00:00Z"));
    expect(yearOnly.truncated).toBe(false);
    expect(yearOnly.occurrences).toHaveLength(52);
  });

  it("a one-off is never truncated", () => {
    const once = series();
    expect(expandOccurrences(once, new Date("2027-01-01T00:00:00Z"), new Date("2028-01-01T00:00:00Z")).truncated).toBe(false);
  });

  it("skips ahead to a window far from the series start", () => {
    const weekly = series({
      startsAt: new Date("2027-01-03T19:00:00Z"), // Sunday 2 PM EST
      endsAt: new Date("2027-01-03T21:00:00Z"),
      recurrence: "weekly",
    });
    const got = occ(
      weekly,
      new Date("2036-06-01T00:00:00Z"),
      new Date("2036-06-09T00:00:00Z"),
    );
    // June 1, 2036 is a Sunday; 2 PM EDT is 18:00Z.
    expect(got.map((o) => iso(o.startsAt))).toEqual([
      "2036-06-01T18:00:00.000Z",
      "2036-06-08T18:00:00.000Z",
    ]);
  });

  it("returns a one-off only when it overlaps the window, with every field carried", () => {
    const once = series({
      id: "one",
      title: "Board meeting",
      ministryId: null,
      visibility: "leadership",
      status: "proposed",
    });
    const inside = occ(once, new Date("2027-03-01T00:00:00Z"), new Date("2027-04-01T00:00:00Z"));
    expect(inside).toEqual([
      {
        eventId: "one",
        title: "Board meeting",
        startsAt: once.startsAt,
        endsAt: once.endsAt,
        allDay: false,
        status: "proposed",
        visibility: "leadership",
        ministryId: null,
      },
    ]);
    expect(
      occ(once, new Date("2027-04-01T00:00:00Z"), new Date("2027-05-01T00:00:00Z")),
    ).toEqual([]);
  });

  it("an all-day event on January 30, 2027 does not touch January 31", () => {
    const allDay = series({
      startsAt: new Date("2027-01-30T05:00:00Z"), // Toronto midnight
      endsAt: new Date("2027-01-31T05:00:00Z"), // next Toronto midnight, exclusive
      allDay: true,
    });
    const jan31 = occ(
      allDay,
      new Date("2027-01-31T05:00:00Z"),
      new Date("2027-02-01T05:00:00Z"),
    );
    expect(jan31).toEqual([]);
  });

  it("weekly all-day events stay Toronto midnight to midnight across daylight saving", () => {
    const allDay = series({
      startsAt: new Date("2027-03-06T05:00:00Z"), // Saturday March 6, midnight EST
      endsAt: new Date("2027-03-07T05:00:00Z"),
      allDay: true,
      recurrence: "weekly",
      recurrenceUntil: "2027-03-13",
    });
    const got = occ(allDay, new Date("2027-03-01T00:00:00Z"), new Date("2027-04-01T00:00:00Z"));
    expect(got.map((o) => [iso(o.startsAt), iso(o.endsAt)])).toEqual([
      ["2027-03-06T05:00:00.000Z", "2027-03-07T05:00:00.000Z"],
      ["2027-03-13T05:00:00.000Z", "2027-03-14T05:00:00.000Z"], // March 14 midnight is still EST
    ]);
  });

  it("does not mutate the series", () => {
    const weekly = series({ recurrence: "weekly" });
    const before = structuredClone(weekly);
    occ(weekly, new Date("2027-01-01T00:00:00Z"), new Date("2027-06-01T00:00:00Z"));
    expect(weekly).toEqual(before);
  });
});
