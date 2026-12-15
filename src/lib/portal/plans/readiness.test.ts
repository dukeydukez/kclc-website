import { describe, expect, it } from "vitest";
import type { PlanContent } from "./content";
import { fullPlan } from "./fixtures/fullPlan";
import { pruneHidden, readiness } from "./readiness";

const missingIds = (c: PlanContent) => readiness(c).missing.map((m) => m.questionId);

describe("readiness", () => {
  it("lists every required question across the ten sections for an empty plan", () => {
    const result = readiness({});
    expect(result.ready).toBe(false);
    const goal = (n: number) => [`goal${n}.goal`, `goal${n}.measure`, `goal${n}.targetDate`];
    const measure = (id: string) => [`${id}.target`, `${id}.frequency`, `${id}.owner`];
    expect(result.missing.map((m) => m.questionId)).toEqual([
      "leader",
      "email",
      "phone",
      "datePrepared",
      "serves",
      "growth",
      "growthProgress",
      "provision",
      "provisionStewardship",
      "impact",
      "impactMeasure",
      ...goal(1),
      ...goal(2),
      ...goal(3),
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
      "quarter1.milestones",
      "quarter2.milestones",
      "quarter3.milestones",
      "quarter4.milestones",
      "capacity",
      "volunteerCount",
      "volunteersNeeded",
      "safeguarding",
      "spending",
      "events",
      "welcome",
      "welcomeMeasure",
      "belong",
      "belongMeasure",
      "grow",
      "growMeasure",
      ...measure("participation"),
      ...measure("milestone"),
      "risks",
      "leaderName",
      "confirmed",
    ]);
    expect(new Set(result.missing.map((m) => m.section))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  });

  it("labels each missing item in words, with its section", () => {
    const { missing } = readiness({});
    expect(missing[0]).toEqual({ section: 1, questionId: "leader", label: "Ministry leader" });
    expect(missing.find((m) => m.questionId === "goal2.measure")).toEqual({
      section: 3,
      questionId: "goal2.measure",
      label: "How will Goal 2 be measured?",
    });
    expect(missing.find((m) => m.questionId === "goal2.targetDate")?.label).toBe("Goal 2 target date");
    expect(missing.find((m) => m.questionId === "quarter3.milestones")?.label).toBe(
      "Q3 Jul–Sep: major milestones and dates",
    );
    expect(missing.find((m) => m.questionId === "milestone.owner")?.label).toBe("Key program milestone: owner");
  });

  it("treats blank and whitespace-only text as unanswered", () => {
    expect(missingIds({ leader: "   " })).toContain("leader");
    expect(missingIds({ leader: "Grace" })).not.toContain("leader");
    expect(missingIds({ datePrepared: "" })).toContain("datePrepared");
  });

  it("takes the volunteer count as text, and needs it non-blank", () => {
    expect(missingIds({ volunteerCount: "8–10" })).not.toContain("volunteerCount");
    expect(missingIds({ volunteerCount: "0" })).not.toContain("volunteerCount");
    expect(missingIds({ volunteerCount: "  " })).toContain("volunteerCount");
  });

  it("needs the declaration ticked, not just present", () => {
    expect(missingIds({ confirmed: false })).toContain("confirmed");
    expect(missingIds({ confirmed: true })).not.toContain("confirmed");
  });

  it("requires no budget-line answers when spending is No", () => {
    const ids = missingIds({ ...fullPlan, spending: "No", budgetLines: [{ item: "" }] });
    expect(ids).toEqual([]);
  });

  it("requires at least one budget line with item, cost and source when spending is Yes", () => {
    expect(readiness({ ...fullPlan, budgetLines: [] }).missing).toEqual([
      { section: 7, questionId: "budgetLines", label: "Proposed budget items" },
    ]);
    expect(readiness({ ...fullPlan, budgetLines: undefined }).missing.map((m) => m.questionId)).toEqual([
      "budgetLines",
    ]);
    expect(readiness({ ...fullPlan, budgetLines: [{ month: 3, note: "Easter" }] }).missing).toEqual([
      { section: 7, questionId: "budgetLines.0.item", label: "Budget line 1: Item/initiative" },
      { section: 7, questionId: "budgetLines.0.costCents", label: "Budget line 1: Estimated cost" },
      { section: 7, questionId: "budgetLines.0.source", label: "Budget line 1: Funding source" },
    ]);
  });

  it("doesn’t require a month or note on a budget line, and accepts a zero cost", () => {
    const line = { item: "Donated tables", costCents: 0, source: "Donation/designated gift" as const };
    expect(readiness({ ...fullPlan, budgetLines: [line] }).ready).toBe(true);
  });

  it("requires the budget lines when spending is TBD, since Patrick branches TBD to Q56", () => {
    expect(missingIds({ ...fullPlan, spending: "TBD", budgetLines: [] })).toEqual(["budgetLines"]);
  });

  it("doesn’t require Q50 when volunteers is No", () => {
    expect(missingIds({ ...fullPlan, volunteersNeeded: "No", volunteerNeeds: "" })).toEqual([]);
  });

  it("requires Q50 when volunteers is Yes or Unsure", () => {
    expect(missingIds({ ...fullPlan, volunteersNeeded: "Unsure", volunteerNeeds: "" })).toEqual(["volunteerNeeds"]);
  });

  it("requires Q53 when safeguarding is To be confirmed", () => {
    expect(readiness({ ...fullPlan, safeguarding: "To be confirmed", safeguardingProcess: undefined }).missing).toEqual([
      {
        section: 6,
        questionId: "safeguardingProcess",
        label: "Describe the current safeguarding process and support required",
      },
    ]);
  });

  it("doesn’t require Q53 when safeguarding is No", () => {
    expect(missingIds({ ...fullPlan, safeguarding: "No", safeguardingProcess: "" })).toEqual([]);
  });

  it("requires at least one event card, each with a name and a date, when events is Yes", () => {
    expect(missingIds({ ...fullPlan, eventCards: [] })).toEqual(["eventCards"]);
    expect(readiness({ ...fullPlan, eventCards: [{ purpose: "Fun" }, { name: "Picnic", date: "2027-07-01" }] }).missing).toEqual([
      { section: 8, questionId: "eventCards.0.name", label: "Event 1: Event/activity name" },
      { section: 8, questionId: "eventCards.0.date", label: "Event 1: Date/time/location" },
    ]);
  });

  it("requires no event cards when events is No", () => {
    expect(missingIds({ ...fullPlan, events: "No", eventCards: [{}] })).toEqual([]);
  });

  it("finds the full fixture plan ready", () => {
    expect(readiness(fullPlan)).toEqual({ ready: true, missing: [] });
  });
});

describe("pruneHidden", () => {
  it("drops the budget lines and alternatives when spending is No, and leaves the rest unchanged", () => {
    const draft: PlanContent = { ...fullPlan, spending: "No" };
    const { budgetLines, alternatives, ...rest } = draft;
    expect(budgetLines).toBeDefined();
    expect(alternatives).toBeDefined();
    expect(pruneHidden(draft)).toEqual(rest);
  });

  it("returns a new object and never changes the draft", () => {
    const draft: PlanContent = { ...fullPlan, spending: "No", events: "No", volunteersNeeded: "No" };
    const copy = structuredClone(draft);
    const pruned = pruneHidden(draft);
    expect(pruned).not.toBe(draft);
    expect(draft).toEqual(copy);
    expect(pruned).not.toHaveProperty("eventCards");
    expect(pruned).not.toHaveProperty("volunteerNeeds");
  });

  it("keeps everything when every branch is open", () => {
    expect(pruneHidden(fullPlan)).toEqual(fullPlan);
  });
});
