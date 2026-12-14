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
});
