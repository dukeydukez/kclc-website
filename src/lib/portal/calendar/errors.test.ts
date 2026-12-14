import { describe, expect, it } from "vitest";
import { blackoutFieldErrors, blackoutRefusal, mapEventWriteError } from "./errors";

describe("mapEventWriteError", () => {
  it("turns the trigger's blackout refusal into a start-date field error", () => {
    const out = mapEventWriteError({ code: "23514", message: "This date is reserved: All-staff meeting (proposed)" });
    expect(out.fieldErrors?.startDate).toBe("This date is reserved: All-staff meeting (proposed). Choose another date.");
    expect(out.error).toBe("Check the highlighted fields.");
  });

  it("does not mistake another check violation for a blackout", () => {
    const out = mapEventWriteError({ code: "23514", message: 'new row for relation "events" violates check constraint' });
    expect(out.fieldErrors).toBeUndefined();
    expect(out.error).toBe("Something went wrong. Please try again.");
  });

  it("an RLS refusal on insert points at the ministry", () => {
    const out = mapEventWriteError({ code: "42501", message: 'new row violates row-level security policy for table "events"' });
    expect(out.fieldErrors?.ministryId).toBe("You can only propose events for ministries you belong to.");
  });

  it("a ministry move outside your ministries points at the ministry", () => {
    expect(mapEventWriteError({ code: "42501", message: "you are not a member of that ministry" }).fieldErrors?.ministryId).toBeDefined();
  });

  it("only-leadership refusals read plainly", () => {
    expect(mapEventWriteError({ code: "42501", message: "only leadership can confirm or decline events" }).error).toBe(
      "Only leadership can approve or decline events.",
    );
  });

  it("never passes database text through", () => {
    const out = mapEventWriteError({ code: "XX000", message: "internal: secret detail" });
    expect(JSON.stringify(out)).not.toContain("secret");
  });
});

describe("blackoutRefusal", () => {
  it("names the first reserved date and counts the rest", () => {
    const out = blackoutRefusal([
      { date: "2027-01-31", label: "All-staff meeting (proposed)" },
      { date: "2027-04-25", label: "All-staff meeting (proposed)" },
    ]);
    expect(out).toBe("A repeat lands on a reserved date: All-staff meeting (proposed), January 31, 2027, and 1 more. Change the dates or end the repeat sooner.");
  });

  it("reads cleanly for a single date", () => {
    expect(blackoutRefusal([{ date: "2027-01-31", label: "Watch Night" }])).toBe(
      "A repeat lands on a reserved date: Watch Night, January 31, 2027. Change the dates or end the repeat sooner.",
    );
  });
});

describe("blackoutFieldErrors", () => {
  it("puts a first-date hit on the start date", () => {
    expect(blackoutFieldErrors([{ date: "2027-03-28", label: "Easter Sunday" }], "2027-03-28")).toEqual({
      startDate: "This date is reserved: Easter Sunday. Choose another date.",
    });
  });

  it("puts a later repeat's hit on the repeat end date", () => {
    const out = blackoutFieldErrors([{ date: "2027-03-26", label: "Good Friday" }], "2027-03-12");
    expect(Object.keys(out ?? {})).toEqual(["recurrenceUntil"]);
    expect(out?.recurrenceUntil).toContain("Good Friday, March 26, 2027");
  });

  it("returns null with no hits", () => {
    expect(blackoutFieldErrors([], "2027-03-12")).toBeNull();
  });
});
