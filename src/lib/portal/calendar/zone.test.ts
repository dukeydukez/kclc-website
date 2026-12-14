import { describe, expect, it } from "vitest";
import { fromLocalMs, toLocalMs } from "./zone";

const local = (iso: string) => Date.parse(`${iso}Z`);

describe("fromLocalMs", () => {
  it("a time in the spring-forward gap resolves to the later instant: 2:30 AM March 14, 2027 is 3:30 AM EDT", () => {
    expect(fromLocalMs(local("2027-03-14T02:30:00")).toISOString()).toBe("2027-03-14T07:30:00.000Z");
  });

  it("2:00 AM March 14, 2027 (the gap's first minute) becomes 3:00 AM EDT", () => {
    expect(fromLocalMs(local("2027-03-14T02:00:00")).toISOString()).toBe("2027-03-14T07:00:00.000Z");
  });

  it("times either side of the gap are exact", () => {
    expect(fromLocalMs(local("2027-03-14T01:59:00")).toISOString()).toBe("2027-03-14T06:59:00.000Z");
    expect(fromLocalMs(local("2027-03-14T03:00:00")).toISOString()).toBe("2027-03-14T07:00:00.000Z");
    expect(fromLocalMs(local("2027-03-14T19:00:00")).toISOString()).toBe("2027-03-14T23:00:00.000Z");
  });

  it("an ambiguous fall-back time takes the first (daylight) reading", () => {
    expect(fromLocalMs(local("2027-11-07T01:30:00")).toISOString()).toBe("2027-11-07T05:30:00.000Z");
  });

  it("round-trips ordinary times", () => {
    const ms = local("2027-01-31T23:30:00");
    expect(toLocalMs(fromLocalMs(ms))).toBe(ms);
  });
});
