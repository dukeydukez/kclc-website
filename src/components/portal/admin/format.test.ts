import { describe, expect, it } from "vitest";
import { formatDay, formatStamp } from "./format";

describe("admin date formatting", () => {
  it("reads Month Day, Year without shifting date-only values", () => {
    expect(formatDay("2027-01-31")).toBe("January 31, 2027");
  });

  it("shows timestamps in Toronto time", () => {
    // 04:30 UTC on February 1 is 11:30 PM on January 31 in Toronto.
    expect(formatStamp("2027-02-01T04:30:00Z")).toMatch(/^January 31, 2027/);
  });

  it("uses the house time style, the same as the calendar and the digest", () => {
    expect(formatStamp("2027-01-04T15:00:00Z")).toBe("January 4, 2027, 10:00 AM");
    expect(formatStamp("2027-06-19T16:00:00Z")).toBe("June 19, 2027, 12:00 PM");
  });

  it("never ends in a full stop, so a sentence can add its own", () => {
    expect(formatStamp("2027-01-04T15:00:00Z")).not.toMatch(/\.$/);
  });
});
