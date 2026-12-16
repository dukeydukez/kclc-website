import { describe, expect, it } from "vitest";
import { ROLE_LABELS, formatDay, formatStamp, ministryList, roleLine } from "./format";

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

describe("ministryList", () => {
  it("joins ministries with commas and keeps each name's last two words together", () => {
    expect(ministryList(["Youth", "Hospitality and Welcome Team"])).toBe("Youth, Hospitality and Welcome Team");
    expect(ministryList(["Children’s Ministry (lead)"])).toBe("Children’s Ministry (lead)");
  });

  it("says None for no ministries", () => {
    expect(ministryList([])).toBe("None");
  });
});

describe("roleLine", () => {
  it("adds You after the role title for the signed-in admin, the dot glued to the title", () => {
    expect(roleLine("Youth Pastor", true)).toBe("Youth Pastor\u00A0· You");
  });
  it("is just the title for anyone else, and just You when there's no title", () => {
    expect(roleLine("Youth Pastor", false)).toBe("Youth Pastor");
    expect(roleLine(null, true)).toBe("You");
    expect(roleLine("  ", false)).toBeNull();
  });
});

describe("ROLE_LABELS", () => {
  it("offers only the staff roles an admin can grant, never member", () => {
    expect(Object.keys(ROLE_LABELS)).toEqual(["super_admin", "admin", "leadership", "staff"]);
  });
});
