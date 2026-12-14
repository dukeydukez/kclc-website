import { describe, expect, it } from "vitest";
import { DIGEST_HOUR, DIGEST_WEEKDAY, digestWeek, isDigestTime } from "./week";

describe("digestWeek", () => {
  it("digestWeek at 7:30 AM Toronto on Monday, March 15, 2027 starts 2027-03-15 and ends 2027-03-22 at Toronto midnight", () => {
    // 7:30 AM EDT is 11:30 UTC.
    const week = digestWeek(new Date("2027-03-15T11:30:00Z"));
    expect(week.weekStart).toBe("2027-03-15");
    expect(week.from.toISOString()).toBe("2027-03-15T04:00:00.000Z");
    expect(week.to.toISOString()).toBe("2027-03-22T04:00:00.000Z");
  });

  it("a Sunday evening in Toronto still belongs to the week that started the Monday before", () => {
    // 11:30 PM EST on Sunday, January 10, 2027 is 04:30 UTC on Monday.
    const week = digestWeek(new Date("2027-01-11T04:30:00Z"));
    expect(week.weekStart).toBe("2027-01-04");
    expect(week.from.toISOString()).toBe("2027-01-04T05:00:00.000Z");
    expect(week.to.toISOString()).toBe("2027-01-11T05:00:00.000Z");
  });

  it("a week across the spring change is 167 hours long", () => {
    const week = digestWeek(new Date("2027-03-10T15:00:00Z"));
    expect(week.weekStart).toBe("2027-03-08");
    expect(week.from.toISOString()).toBe("2027-03-08T05:00:00.000Z");
    expect(week.to.toISOString()).toBe("2027-03-15T04:00:00.000Z");
  });
});

describe("isDigestTime", () => {
  it("is Monday at 7 AM Toronto", () => {
    expect(DIGEST_WEEKDAY).toBe(1);
    expect(DIGEST_HOUR).toBe(7);
  });

  it("isDigestTime: Monday, January 4, 2027 is true at 12:05 UTC and false at 11:05 UTC; Monday, March 15, 2027 is true at 11:05 UTC and false at 12:05 UTC; Monday, November 8, 2027 is true at 12:05 UTC", () => {
    expect(isDigestTime(new Date("2027-01-04T12:05:00Z"))).toBe(true);
    expect(isDigestTime(new Date("2027-01-04T11:05:00Z"))).toBe(false);
    expect(isDigestTime(new Date("2027-03-15T11:05:00Z"))).toBe(true);
    expect(isDigestTime(new Date("2027-03-15T12:05:00Z"))).toBe(false);
    expect(isDigestTime(new Date("2027-11-08T12:05:00Z"))).toBe(true);
    expect(isDigestTime(new Date("2027-11-08T11:05:00Z"))).toBe(false);
  });

  it("is false at 7 AM Toronto on other days", () => {
    expect(isDigestTime(new Date("2027-03-16T11:05:00Z"))).toBe(false);
    expect(isDigestTime(new Date("2027-03-14T11:05:00Z"))).toBe(false);
  });
});

describe("formatWeekStart", () => {
  it("reads a week start as Month Day, Year without shifting a day", async () => {
    const { formatWeekStart } = await import("./week");
    expect(formatWeekStart("2027-03-15")).toBe("March 15, 2027");
    expect(formatWeekStart("2027-11-08")).toBe("November 8, 2027");
  });
});
