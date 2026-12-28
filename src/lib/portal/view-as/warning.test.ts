import { describe, expect, it } from "vitest";
import { type TargetFacts, targetBlockWarning } from "./warning";

const TODAY = "2027-01-06";

const facts = (extra: Partial<TargetFacts> = {}): TargetFacts => ({
  status: "approved",
  churchRole: "staff",
  mfaRequiredFrom: null,
  detailsAnswered: true,
  sensitiveMember: false,
  mfaEnrolled: false,
  ...extra,
});

describe("targetBlockWarning", () => {
  it("leadership with a due date and no factor", () => {
    expect(targetBlockWarning(facts({ churchRole: "leadership", mfaRequiredFrom: "2027-01-05" }), "Celine", TODAY)).toBe(
      "Celine can’t get in yet: two-step setup not done (required since January 5, 2027).",
    );
  });

  it("a sensitive member with a due date and no factor names the date", () => {
    expect(
      targetBlockWarning(facts({ churchRole: "admin", mfaRequiredFrom: "2027-01-05", sensitiveMember: true }), "Celine", TODAY),
    ).toBe("Celine can’t get in yet: two-step setup not done (required since January 5, 2027).");
  });

  it("guard: staff with a due date alone is not a block (staff are never forced by date)", () => {
    expect(targetBlockWarning(facts({ mfaRequiredFrom: "2027-01-05" }), "Celine", TODAY)).toBeNull();
  });

  it("a sensitive member with no due date", () => {
    expect(targetBlockWarning(facts({ sensitiveMember: true }), "Celine", TODAY)).toBe(
      "Celine can’t get in yet: two-step setup not done (required for a sensitive folder).",
    );
  });

  it("a staff sensitive member whose date has passed is required for the folder, not the date", () => {
    expect(targetBlockWarning(facts({ sensitiveMember: true, mfaRequiredFrom: "2027-01-05" }), "Celine", TODAY)).toBe(
      "Celine can’t get in yet: two-step setup not done (required for a sensitive folder).",
    );
  });

  it("a leadership sensitive member whose date is in the future is required for the folder", () => {
    expect(
      targetBlockWarning(facts({ churchRole: "leadership", sensitiveMember: true, mfaRequiredFrom: "2027-02-01" }), "Celine", TODAY),
    ).toBe("Celine can’t get in yet: two-step setup not done (required for a sensitive folder).");
  });

  it("super admin, admin and leadership with no date are required now", () => {
    for (const churchRole of ["super_admin", "admin", "leadership"] as const) {
      expect(targetBlockWarning(facts({ churchRole }), "Celine", TODAY)).toBe(
        "Celine can’t get in yet: two-step setup not done (required now).",
      );
    }
  });

  it("About you not answered", () => {
    expect(targetBlockWarning(facts({ detailsAnswered: false }), "Celine", TODAY)).toBe(
      "Celine can’t get in yet: About you not answered.",
    );
  });

  it("pending", () => {
    expect(targetBlockWarning(facts({ status: "pending" }), "Celine", TODAY)).toBe(
      "Celine can’t get in yet: account waiting for approval.",
    );
    expect(targetBlockWarning(facts({ status: undefined }), "Celine", TODAY)).toBe(
      "Celine can’t get in yet: account waiting for approval.",
    );
  });

  it("suspended", () => {
    expect(targetBlockWarning(facts({ status: "suspended" }), "Celine", TODAY)).toBe("Celine can’t get in: account suspended.");
  });

  it("declined", () => {
    expect(targetBlockWarning(facts({ status: "declined" }), "Celine", TODAY)).toBe("Celine can’t get in: account declined.");
  });

  it("enrolled but not verified is not a block", () => {
    expect(targetBlockWarning(facts({ churchRole: "admin", mfaEnrolled: true }), "Celine", TODAY)).toBeNull();
  });

  it("approved, answered, no two-step due", () => {
    expect(targetBlockWarning(facts(), "Celine", TODAY)).toBeNull();
  });

  it("date in the future is not a block", () => {
    expect(targetBlockWarning(facts({ churchRole: "leadership", mfaRequiredFrom: "2027-01-07" }), "Celine", TODAY)).toBeNull();
  });

  it("capitalizes a blank name's stand-in at the start of the line", () => {
    expect(targetBlockWarning(facts({ detailsAnswered: false }), "this person", TODAY)).toBe(
      "This person can’t get in yet: About you not answered.",
    );
    expect(targetBlockWarning(facts({ status: "suspended" }), "this person", TODAY)).toBe(
      "This person can’t get in: account suspended.",
    );
  });

  it("puts two-step ahead of About you, as the proxy would", () => {
    expect(targetBlockWarning(facts({ churchRole: "admin", detailsAnswered: false }), "Celine", TODAY)).toBe(
      "Celine can’t get in yet: two-step setup not done (required now).",
    );
  });
});
