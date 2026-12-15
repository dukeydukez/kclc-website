import { describe, expect, it } from "vitest";
import type { PlanContent } from "./content";
import { fullPlan } from "./fixtures/fullPlan";
import { PLAN_SECTIONS } from "./questions";
import { pruneHidden, readiness, sectionHasAnswers, sectionStatus, sectionsDone } from "./readiness";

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
      "welcome",
      "welcomeMeasure",
      "belong",
      "belongMeasure",
      "grow",
      "growMeasure",
      ...measure("participation"),
      ...measure("milestone"),
      "leaderName",
    ]);
    expect(new Set(result.missing.map((m) => m.section))).toEqual(new Set([1, 2, 3, 4, 5, 6, 9, 10]));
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

  it("finds a plan filled in exactly from the Word form ready: no risks, confirm box, phone or branch answers", () => {
    const {
      risks: _risks,
      confirmed: _confirmed,
      phone: _phone,
      volunteersNeeded: _v,
      safeguarding: _s,
      spending: _sp,
      events: _e,
      ...wordForm
    } = fullPlan;
    expect(readiness(wordForm)).toEqual({ ready: true, missing: [] });
  });

  it("doesn’t need the follow-ups while their branch question is unanswered", () => {
    const { volunteersNeeded: _v, safeguarding: _s, spending: _sp, events: _e, ...rest } = fullPlan;
    const blank = { ...rest, volunteerNeeds: "", safeguardingProcess: "", budgetLines: [], alternatives: "", eventCards: [] };
    expect(readiness(blank)).toEqual({ ready: true, missing: [] });
  });

  it("still needs item, cost and source on a budget line typed while spending is unanswered", () => {
    const { spending: _sp, ...rest } = fullPlan;
    expect(missingIds({ ...rest, budgetLines: [{ item: "Banners" }] })).toEqual(["budgetLines.0.costCents", "budgetLines.0.source"]);
  });

  it("still needs a name and date on an event card typed while events is unanswered", () => {
    const { events: _e, ...rest } = fullPlan;
    expect(missingIds({ ...rest, eventCards: [{ purpose: "Fun" }] })).toEqual(["eventCards.0.name", "eventCards.0.date"]);
  });

  it("ignores a completely blank budget line or event card while its branch is unanswered", () => {
    const { spending: _sp, events: _e, ...rest } = fullPlan;
    expect(readiness({ ...rest, budgetLines: [{}, { item: "", month: null, note: "  " }], eventCards: [{}, { name: "" }] })).toEqual({
      ready: true,
      missing: [],
    });
  });

  it("counts only filled lines toward a required list, and still blocks a partly filled one", () => {
    expect(missingIds({ ...fullPlan, budgetLines: [{}] })).toEqual(["budgetLines"]);
    expect(missingIds({ ...fullPlan, budgetLines: [{}, { item: "Banners" }] })).toEqual(["budgetLines.1.costCents", "budgetLines.1.source"]);
    expect(missingIds({ ...fullPlan, eventCards: [{}, { name: "Picnic" }] })).toEqual(["eventCards.1.date"]);
  });

  it("needs neither the date signed nor the other measure", () => {
    expect(missingIds({})).not.toContain("dateSigned");
    expect(missingIds({}).filter((id) => id.startsWith("otherMeasure"))).toEqual([]);
  });

  it("accepts any text as an event’s date, time and location", () => {
    expect(readiness({ ...fullPlan, eventCards: [{ name: "Picnic", date: "TBD in May" }] }).ready).toBe(true);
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
    expect(readiness({ ...fullPlan, eventCards: [{ purpose: "Fun" }, { name: "Picnic", date: "July 1, after service, the hall" }] }).missing).toEqual([
      { section: 8, questionId: "eventCards.0.name", label: "Event 1: Event/activity name" },
      { section: 8, questionId: "eventCards.0.date", label: "Event 1: Proposed date, time and location" },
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

  it("keeps the budget lines while spending is unanswered, and drops them only for an explicit No", () => {
    const { spending: _sp, ...unanswered } = fullPlan;
    expect(pruneHidden(unanswered)).toEqual(unanswered);
    expect(pruneHidden({ ...unanswered, spending: "No" })).not.toHaveProperty("budgetLines");
  });

  it("drops the safeguards owner with the safeguarding process when safeguarding is No", () => {
    const pruned = pruneHidden({ ...fullPlan, safeguarding: "No" });
    expect(pruned).not.toHaveProperty("safeguardingProcess");
    expect(pruned).not.toHaveProperty("safeguardsOwner");
  });

  it("drops completely blank budget lines and event cards, and keeps partly filled ones", () => {
    const draft: PlanContent = {
      ...fullPlan,
      budgetLines: [{}, ...(fullPlan.budgetLines ?? []), { month: null, note: "" }],
      eventCards: [{ name: "  " }, { name: "Picnic" }],
    };
    const copy = structuredClone(draft);
    const pruned = pruneHidden(draft);
    expect(pruned.budgetLines).toEqual(fullPlan.budgetLines);
    expect(pruned.eventCards).toEqual([{ name: "Picnic" }]);
    expect(draft).toEqual(copy);
  });

  it("keeps everything when every branch is open", () => {
    expect(pruneHidden(fullPlan)).toEqual(fullPlan);
  });
});

describe("sectionHasAnswers", () => {
  const section = (n: number) => PLAN_SECTIONS.find((s) => s.number === n)!;

  it("is false for a blank plan and for groups and lists with nothing typed in them", () => {
    expect(PLAN_SECTIONS.some((s) => sectionHasAnswers(s, {}))).toBe(false);
    const empty = { goal1: { goal: " ", measure: "" }, budgetLines: [{ item: "", month: null, note: "", costCents: null, source: "" }] } as unknown as PlanContent;
    expect(PLAN_SECTIONS.some((s) => sectionHasAnswers(s, empty))).toBe(false);
  });

  it("is true once anything in the section is typed, chosen or ticked", () => {
    expect(sectionHasAnswers(section(1), { leader: "Grace" })).toBe(true);
    expect(sectionHasAnswers(section(2), { leader: "Grace" })).toBe(false);
    expect(PLAN_SECTIONS.every((s) => sectionHasAnswers(s, fullPlan))).toBe(true);
  });
});

describe("sectionsDone", () => {
  it("counts a section once it has answers and nothing it needs is missing", () => {
    expect(sectionsDone({})).toBe(0);
    // Started but missing the email and date: not done yet.
    expect(sectionsDone({ leader: "Grace" })).toBe(0);
    expect(sectionsDone({ leader: "Grace", email: "media@kclcministries.org", datePrepared: "2026-12-15" })).toBe(1);
    expect(sectionsDone(fullPlan)).toBe(PLAN_SECTIONS.length);
  });
});

describe("sectionStatus", () => {
  it("says which sections are done, in Patrick's order", () => {
    expect(sectionStatus({})).toEqual(Array(10).fill(false));
    expect(sectionStatus({ leader: "Grace", email: "media@kclcministries.org", datePrepared: "2026-12-15" })).toEqual([true, ...Array(9).fill(false)]);
    expect(sectionStatus(fullPlan)).toEqual(Array(10).fill(true));
  });
});
