import { describe, expect, it } from "vitest";
import { budgetTotalCents, planContentSchema, type PlanContent } from "./content";

describe("planContentSchema", () => {
  it("parses an empty draft", () => {
    expect(planContentSchema.safeParse({}).success).toBe(true);
  });

  it("strips an unknown top-level key", () => {
    const parsed = planContentSchema.parse({ leader: "Sister Grace", notAQuestion: "x" });
    expect(parsed).toEqual({ leader: "Sister Grace" });
  });

  it("stores the volunteer count as text, the way leads write it", () => {
    expect(planContentSchema.parse({ volunteerCount: "about 12" })).toEqual({ volunteerCount: "about 12" });
    expect(planContentSchema.safeParse({ volunteerCount: 12 }).success).toBe(false);
  });

  it("refuses a budget line in month 13", () => {
    const result = planContentSchema.safeParse({ budgetLines: [{ item: "Banners", month: 13 }] });
    expect(result.success).toBe(false);
  });

  it("accepts a budget line with a blank month", () => {
    const result = planContentSchema.safeParse({ budgetLines: [{ item: "Banners", month: null, costCents: 5000 }] });
    expect(result.success).toBe(true);
  });

  it("refuses money that isn’t whole cents", () => {
    expect(planContentSchema.safeParse({ budgetLines: [{ costCents: 12.5 }] }).success).toBe(false);
    expect(planContentSchema.safeParse({ budgetLines: [{ costCents: -1 }] }).success).toBe(false);
  });

  it("refuses a funding source that isn’t on Patrick’s list", () => {
    expect(planContentSchema.safeParse({ budgetLines: [{ source: "Bake sale" }] }).success).toBe(false);
  });

  it("refuses an event date that isn’t an ISO date", () => {
    expect(planContentSchema.safeParse({ eventCards: [{ name: "Picnic", date: "June 5" }] }).success).toBe(false);
    expect(planContentSchema.safeParse({ eventCards: [{ name: "Picnic", date: "2027-06-05" }] }).success).toBe(true);
  });
});

describe("budgetTotalCents", () => {
  const lines: PlanContent["budgetLines"] = [
    { item: "Banners", costCents: 120050 },
    { item: "Snacks", costCents: 2500 },
    { item: "Not priced yet" },
  ];

  it("sums the lines when spending is Yes or TBD", () => {
    expect(budgetTotalCents({ spending: "Yes", budgetLines: lines })).toBe(122550);
    expect(budgetTotalCents({ spending: "TBD", budgetLines: lines })).toBe(122550);
  });

  it("ignores hidden lines when spending is No", () => {
    expect(budgetTotalCents({ spending: "No", budgetLines: lines })).toBe(0);
  });

  it("is zero with no lines", () => {
    expect(budgetTotalCents({ spending: "Yes" })).toBe(0);
  });
});
