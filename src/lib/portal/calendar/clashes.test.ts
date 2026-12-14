import { describe, expect, it } from "vitest";
import { findClashes } from "./clashes";
import { series } from "./test-fixtures";

// Sunday 2–4 PM in the main church area, every week from January 3, 2027.
const sundayService = series({
  id: "weekly-hall",
  title: "Sunday prayer",
  startsAt: new Date("2027-01-03T19:00:00Z"), // 2 PM EST
  endsAt: new Date("2027-01-03T21:00:00Z"), // 4 PM EST
  recurrence: "weekly",
});

// Sunday, May 16, 2027, 3–4 PM EDT.
const mayOneOff = series({
  id: "one-off",
  title: "Youth rehearsal",
  startsAt: new Date("2027-05-16T19:00:00Z"),
  endsAt: new Date("2027-05-16T20:00:00Z"),
});

describe("findClashes", () => {
  it("weekly Sunday 2–4 PM main-hall series clashes with a one-off on Sunday, May 16, 2027, 3 PM, and names it", () => {
    expect(findClashes(mayOneOff, [sundayService])).toEqual([
      {
        eventId: "weekly-hall",
        title: "Sunday prayer",
        startsAt: new Date("2027-05-16T18:00:00Z"), // 2 PM EDT
      },
    ]);
  });

  it("a new weekly series names the one-off booked months later", () => {
    expect(findClashes(sundayService, [mayOneOff])).toEqual([
      { eventId: "one-off", title: "Youth rehearsal", startsAt: mayOneOff.startsAt },
    ]);
  });

  it("no clash when the other event is Online or declined", () => {
    const online = { ...mayOneOff, locationBookable: false };
    const declined = { ...mayOneOff, status: "declined" as const };
    expect(findClashes(sundayService, [online, declined])).toEqual([]);
  });

  it("no clash when the candidate itself is not at a bookable location or is declined", () => {
    expect(findClashes({ ...mayOneOff, locationBookable: false }, [sundayService])).toEqual([]);
    expect(findClashes({ ...mayOneOff, status: "declined" }, [sundayService])).toEqual([]);
  });

  it("excludes the candidate itself (same id)", () => {
    expect(findClashes(sundayService, [sundayService])).toEqual([]);
  });

  it("touching events (one ends exactly when the other starts) do not clash", () => {
    const afterService = series({
      id: "after",
      startsAt: new Date("2027-05-16T20:00:00Z"), // 4 PM EDT, when prayer ends
      endsAt: new Date("2027-05-16T21:00:00Z"),
    });
    const beforeService = series({
      id: "before",
      startsAt: new Date("2027-05-16T17:00:00Z"),
      endsAt: new Date("2027-05-16T18:00:00Z"), // 2 PM EDT, when prayer starts
    });
    expect(findClashes(afterService, [sundayService])).toEqual([]);
    expect(findClashes(beforeService, [sundayService])).toEqual([]);
  });

  it("defaults the window to 12 months from the candidate's start", () => {
    const nextYear = series({
      id: "far",
      startsAt: new Date("2028-01-09T19:00:00Z"), // Sunday Jan 9, 2028, 2 PM EST
      endsAt: new Date("2028-01-09T20:00:00Z"),
    });
    const lateDecember = series({
      id: "dec",
      startsAt: new Date("2027-12-26T19:00:00Z"), // Sunday Dec 26, 2027
      endsAt: new Date("2027-12-26T20:00:00Z"),
    });
    expect(findClashes(sundayService, [nextYear])).toEqual([]);
    expect(findClashes(sundayService, [lateDecember]).map((c) => c.eventId)).toEqual(["dec"]);
  });

  it("uses an explicit window and lists every clashing occurrence in time order", () => {
    const window = {
      from: new Date("2027-02-01T00:00:00Z"),
      to: new Date("2027-03-01T00:00:00Z"),
    };
    const weeklyRehearsal = series({
      id: "rehearsal",
      title: "Choir rehearsal",
      startsAt: new Date("2027-01-03T20:00:00Z"), // Sundays 3–5 PM EST
      endsAt: new Date("2027-01-03T22:00:00Z"),
      recurrence: "weekly",
    });
    const got = findClashes(sundayService, [weeklyRehearsal], window);
    expect(got.map((c) => c.startsAt.toISOString())).toEqual([
      "2027-02-07T20:00:00.000Z",
      "2027-02-14T20:00:00.000Z",
      "2027-02-21T20:00:00.000Z",
      "2027-02-28T20:00:00.000Z",
    ]);
    expect(new Set(got.map((c) => c.title))).toEqual(new Set(["Choir rehearsal"]));
  });
});
