import { describe, expect, it } from "vitest";
import {
  addWeeks,
  earliestEligibleSunday,
  eligibleSundays,
  formatSunday,
  isEligible,
  weeksBetween,
  deadlineFor,
  formatDeadlineDay,
} from "./schedule";

// Toronto is UTC-5 in winter (EST) and UTC-4 in summer (EDT).
const est = (iso: string) => new Date(`${iso}-05:00`);
const edt = (iso: string) => new Date(`${iso}-04:00`);

describe("earliestEligibleSunday", () => {
  it("Thursday midday rolls past this Sunday to next", () => {
    expect(earliestEligibleSunday(est("2026-12-10T12:00:00"))).toBe("2026-12-20");
  });
  it("Wednesday midday still makes this Sunday", () => {
    expect(earliestEligibleSunday(est("2026-12-09T12:00:00"))).toBe("2026-12-13");
  });
  it("Wednesday 11:59 PM still makes this Sunday", () => {
    expect(earliestEligibleSunday(est("2026-12-09T23:59:00"))).toBe("2026-12-13");
  });
  it("Thursday 12:00 AM misses this Sunday", () => {
    expect(earliestEligibleSunday(est("2026-12-10T00:00:00"))).toBe("2026-12-20");
  });
  it("Sunday morning targets next Sunday", () => {
    expect(earliestEligibleSunday(est("2026-12-13T09:00:00"))).toBe("2026-12-20");
  });
  it("Monday makes the coming Sunday", () => {
    expect(earliestEligibleSunday(est("2026-12-14T10:00:00"))).toBe("2026-12-20");
  });
  it("handles the week after spring-forward (DST starts 14 Mar 2027)", () => {
    expect(earliestEligibleSunday(edt("2027-03-17T23:30:00"))).toBe("2027-03-21");
    expect(earliestEligibleSunday(edt("2027-03-18T00:30:00"))).toBe("2027-03-28");
  });
  it("uses Toronto time, not UTC (Wed 10 PM Toronto is Thu in UTC)", () => {
    expect(earliestEligibleSunday(est("2026-12-09T22:00:00"))).toBe("2026-12-13");
  });
});

describe("eligibleSundays", () => {
  it("returns 12 consecutive Sundays by default", () => {
    const list = eligibleSundays(est("2026-12-10T12:00:00"));
    expect(list).toHaveLength(12);
    expect(list[0]).toBe("2026-12-20");
    expect(list[1]).toBe("2026-12-27");
    expect(list[2]).toBe("2027-01-03");
  });
});

describe("isEligible", () => {
  const thu = est("2026-12-10T12:00:00");
  it("rejects a Sunday past its cutoff", () => {
    expect(isEligible("2026-12-13", thu)).toBe(false);
  });
  it("accepts the earliest Sunday and later ones", () => {
    expect(isEligible("2026-12-20", thu)).toBe(true);
    expect(isEligible("2027-02-07", thu)).toBe(true);
  });
  it("rejects non-Sundays and junk", () => {
    expect(isEligible("2026-12-21", thu)).toBe(false);
    expect(isEligible("not-a-date", thu)).toBe(false);
  });
});

describe("date helpers", () => {
  it("addWeeks crosses year end", () => {
    expect(addWeeks("2026-12-27", 1)).toBe("2027-01-03");
  });
  it("weeksBetween counts whole weeks", () => {
    expect(weeksBetween("2026-12-20", "2027-01-10")).toBe(3);
  });
  it("formatSunday reads naturally", () => {
    expect(formatSunday("2026-12-20")).toBe("Sunday, December 20");
  });
});

describe("deadlineFor", () => {
  it("is the instant Thursday starts in Toronto (EST)", () => {
    expect(deadlineFor("2026-12-13").toISOString()).toBe("2026-12-10T05:00:00.000Z");
  });
  it("tracks daylight time (EDT)", () => {
    expect(deadlineFor("2027-03-21").toISOString()).toBe("2027-03-18T04:00:00.000Z");
  });
  it("names the Wednesday", () => {
    expect(formatDeadlineDay("2026-12-13")).toBe("Wednesday, December 9");
  });
});
