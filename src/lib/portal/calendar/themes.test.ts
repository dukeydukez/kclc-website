import { describe, expect, it } from "vitest";
import { themeFor } from "./themes";

describe("themeFor", () => {
  it("2027-02-01T04:30Z (Jan 31 11:30 PM Toronto) is January Consecration", () => {
    expect(themeFor(new Date("2027-02-01T04:30:00Z"))).toEqual({
      month: "January",
      theme: "Consecration",
    });
  });

  it("is null for a 2026 date", () => {
    expect(themeFor(new Date("2026-12-31T12:00:00Z"))).toBeNull();
  });

  it("is null for 2028, even when UTC is still in 2027", () => {
    // 2028-01-01T05:30Z is 12:30 AM January 1, 2028 in Toronto.
    expect(themeFor(new Date("2028-01-01T05:30:00Z"))).toBeNull();
    // 2028-01-01T04:30Z is still 11:30 PM December 31, 2027 in Toronto.
    expect(themeFor(new Date("2028-01-01T04:30:00Z"))).toEqual({
      month: "December",
      theme: "Prophetic",
    });
  });

  it("has the exact 2027 themes for every month", () => {
    const themes = Array.from({ length: 12 }, (_, i) =>
      themeFor(new Date(Date.UTC(2027, i, 15, 17)))?.theme,
    );
    expect(themes).toEqual([
      "Consecration",
      "Love & Missions",
      "Life Management",
      "Relationship",
      "Health",
      "Evangelism",
      "Faith",
      "Family",
      "Outreach",
      "Leadership",
      "Worship",
      "Prophetic",
    ]);
  });
});
