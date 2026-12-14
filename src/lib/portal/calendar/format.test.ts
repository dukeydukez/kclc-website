import { describe, expect, it } from "vitest";
import { formatTorontoRange } from "./format";

describe("formatTorontoRange", () => {
  it("formats a timed event on the day Toronto springs forward", () => {
    expect(
      formatTorontoRange(new Date("2027-03-14T23:00:00Z"), new Date("2027-03-15T00:30:00Z"), false),
    ).toBe("Sunday, March 14, 2027, 7:00 PM – 8:30 PM");
  });

  it("formats morning times and minutes", () => {
    expect(
      formatTorontoRange(new Date("2027-01-10T14:05:00Z"), new Date("2027-01-10T17:45:00Z"), false),
    ).toBe("Sunday, January 10, 2027, 9:05 AM – 12:45 PM");
  });

  it("names both days when a timed event runs past midnight", () => {
    expect(
      formatTorontoRange(new Date("2027-04-25T02:00:00Z"), new Date("2027-04-25T05:00:00Z"), false),
    ).toBe("Saturday, April 24, 2027, 10:00 PM – Sunday, April 25, 2027, 1:00 AM");
  });

  it("shows the date only for a one-day all-day event", () => {
    expect(
      formatTorontoRange(new Date("2027-04-24T04:00:00Z"), new Date("2027-04-25T04:00:00Z"), true),
    ).toBe("Saturday, April 24, 2027");
  });

  it("an all-day event on January 30, 2027 does not show January 31", () => {
    expect(
      formatTorontoRange(new Date("2027-01-30T05:00:00Z"), new Date("2027-01-31T05:00:00Z"), true),
    ).toBe("Saturday, January 30, 2027");
  });

  it("shows a date range for a multi-day all-day event", () => {
    expect(
      formatTorontoRange(new Date("2027-04-24T04:00:00Z"), new Date("2027-04-26T04:00:00Z"), true),
    ).toBe("Saturday, April 24, 2027 – Sunday, April 25, 2027");
  });

  it("uses an en dash, never an em dash", () => {
    const out = formatTorontoRange(new Date("2027-03-14T23:00:00Z"), new Date("2027-03-15T00:30:00Z"), false);
    expect(out).toContain(" – ");
    expect(out).not.toContain("—");
  });

  it("a timed event ending at Toronto midnight reads 12:00 AM without repeating the date", () => {
    // Saturday April 24, 2027, 10 PM EDT to Sunday 00:00 EDT.
    expect(
      formatTorontoRange(new Date("2027-04-25T02:00:00Z"), new Date("2027-04-25T04:00:00Z"), false),
    ).toBe("Saturday, April 24, 2027, 10:00 PM – 12:00 AM");
  });
});

