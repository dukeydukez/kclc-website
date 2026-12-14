import { describe, expect, it } from "vitest";
import * as themesModule from "./themes";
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

describe("themes2027", () => {
  it("lists all twelve months in order with the exact theme names", () => {
    const { themes2027 } = themesModule;
    expect(themes2027().map((t) => t.theme)).toEqual([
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

  it("carries no verse until Dwayne supplies verified KJV text", () => {
    const { themes2027, themeFor: tf } = themesModule;
    expect(themes2027().every((t) => t.verse === undefined)).toBe(true);
    expect(tf(new Date("2027-01-15T15:00:00Z"))?.verse).toBeUndefined();
  });
});

describe("themeForMonth", () => {
  it("reads a calendar month key", () => {
    expect(themesModule.themeForMonth("2027-03")).toEqual({ month: "March", theme: "Life Management" });
    expect(themesModule.themeForMonth("2027-12")?.theme).toBe("Prophetic");
  });

  it("is null outside 2027 or for a malformed key", () => {
    expect(themesModule.themeForMonth("2026-12")).toBeNull();
    expect(themesModule.themeForMonth("2027-13")).toBeNull();
    expect(themesModule.themeForMonth("March")).toBeNull();
  });
});
