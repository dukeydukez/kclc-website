import { describe, expect, it } from "vitest";
import { clockReading, msUntilNextMinute } from "./clock";

describe("clockReading", () => {
  it("reads Toronto time, not the device's", () => {
    // 12:58 UTC on December 15, 2026 is 7:58 AM in Toronto (EST).
    expect(clockReading(new Date("2026-12-15T12:58:30Z"))).toEqual({ time: "7:58 AM", date: "Tuesday, December 15" });
  });

  it("follows daylight saving", () => {
    // July 1, 2027, 23:05 UTC is 7:05 PM EDT.
    expect(clockReading(new Date("2027-07-01T23:05:00Z"))).toEqual({ time: "7:05 PM", date: "Thursday, July 1" });
  });

  it("rolls the date at Toronto midnight", () => {
    expect(clockReading(new Date("2027-01-01T04:59:00Z")).date).toBe("Thursday, December 31");
    expect(clockReading(new Date("2027-01-01T05:00:00Z"))).toEqual({ time: "12:00 AM", date: "Friday, January 1" });
  });
});

describe("msUntilNextMinute", () => {
  it("waits until the minute turns", () => {
    expect(msUntilNextMinute(new Date("2026-12-15T12:58:30.250Z"))).toBe(29_750);
    expect(msUntilNextMinute(new Date("2026-12-15T12:58:00.000Z"))).toBe(60_000);
  });
});
