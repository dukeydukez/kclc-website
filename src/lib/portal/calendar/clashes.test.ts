import { describe, expect, it } from "vitest";
import { findClashes, groupClashes } from "./clashes";
import { series } from "./test-fixtures";

const clashesOf = (...args: Parameters<typeof findClashes>) => findClashes(...args).clashes;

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
    expect(clashesOf(mayOneOff, [sundayService])).toEqual([
      {
        eventId: "weekly-hall",
        title: "Sunday prayer",
        startsAt: new Date("2027-05-16T18:00:00Z"), // 2 PM EDT
      },
    ]);
  });

  it("a new weekly series names the one-off booked months later", () => {
    expect(clashesOf(sundayService, [mayOneOff])).toEqual([
      { eventId: "one-off", title: "Youth rehearsal", startsAt: mayOneOff.startsAt },
    ]);
  });

  it("no clash when the other event is Online or declined", () => {
    const online = { ...mayOneOff, locationBookable: false };
    const declined = { ...mayOneOff, status: "declined" as const };
    expect(clashesOf(sundayService, [online, declined])).toEqual([]);
  });

  it("no clash when the candidate itself is not at a bookable location or is declined", () => {
    expect(clashesOf({ ...mayOneOff, locationBookable: false }, [sundayService])).toEqual([]);
    expect(clashesOf({ ...mayOneOff, status: "declined" }, [sundayService])).toEqual([]);
  });

  it("excludes the candidate itself (same id)", () => {
    expect(clashesOf(sundayService, [sundayService])).toEqual([]);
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
    expect(clashesOf(afterService, [sundayService])).toEqual([]);
    expect(clashesOf(beforeService, [sundayService])).toEqual([]);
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
    expect(clashesOf(sundayService, [nextYear])).toEqual([]);
    expect(clashesOf(sundayService, [lateDecember]).map((c) => c.eventId)).toEqual(["dec"]);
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
    const got = clashesOf(sundayService, [weeklyRehearsal], window);
    expect(got.map((c) => c.startsAt.toISOString())).toEqual([
      "2027-02-07T20:00:00.000Z",
      "2027-02-14T20:00:00.000Z",
      "2027-02-21T20:00:00.000Z",
      "2027-02-28T20:00:00.000Z",
    ]);
    expect(new Set(got.map((c) => c.title))).toEqual(new Set(["Choir rehearsal"]));
  });

  it("fails closed when an expansion hits the 500 cap", () => {
    const window = { from: new Date("2027-01-01T00:00:00Z"), to: new Date("2047-01-01T00:00:00Z") };
    const longOther = series({ ...sundayService, id: "long", recurrence: "weekly" });
    const result = findClashes(mayOneOff, [longOther], window);
    expect(result.truncated).toBe(true);
  });

  it("is complete when nothing reaches the cap", () => {
    expect(findClashes(mayOneOff, [sundayService]).truncated).toBe(false);
  });
});

describe("groupClashes", () => {
  it("groups by event, keeps first-clash order and counts the dates", () => {
    const at = (iso: string) => new Date(iso);
    const groups = groupClashes([
      { eventId: "youth", title: "Youth Night", startsAt: at("2027-02-05T23:00:00Z") },
      { eventId: "choir", title: "Choir rehearsal", startsAt: at("2027-02-06T23:00:00Z") },
      { eventId: "youth", title: "Youth Night", startsAt: at("2027-02-12T23:00:00Z") },
    ]);
    expect(groups).toEqual([
      { eventId: "youth", title: "Youth Night", count: 2, first: at("2027-02-05T23:00:00Z") },
      { eventId: "choir", title: "Choir rehearsal", count: 1, first: at("2027-02-06T23:00:00Z") },
    ]);
  });

  it("returns nothing for no clashes", () => {
    expect(groupClashes([])).toEqual([]);
  });
});
