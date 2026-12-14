import { describe, expect, it } from "vitest";
import { seriesReachingFilter } from "./series-filter";

describe("seriesReachingFilter", () => {
  it("keeps one-offs ending after `from` and repeats whose end date hasn't passed (with a month's slack)", () => {
    expect(seriesReachingFilter(new Date("2027-01-04T15:00:00.000Z"))).toBe(
      "and(recurrence.neq.none,or(recurrence_until.is.null,recurrence_until.gte.2026-12-04)),ends_at.gt.2027-01-04T15:00:00.000Z",
    );
  });

  it("takes the Toronto date of `from`, not the UTC one", () => {
    // 03:00 UTC on January 5 is still January 4 in Toronto.
    expect(seriesReachingFilter(new Date("2027-01-05T03:00:00.000Z"))).toContain("recurrence_until.gte.2026-12-04");
  });
});
