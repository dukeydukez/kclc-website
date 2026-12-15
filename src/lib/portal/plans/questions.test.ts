import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { planContentSchema } from "./content";
import { EVENT_CARD_FIELDS, PLAN_SECTIONS, QUESTION_PARTS, visibleQuestions } from "./questions";

// Patrick's template uses straight apostrophes; UI copy uses curly ones.
const straight = (s: string) => s.replace(/’/g, "'");
const templateLines = new Set(
  readFileSync(path.resolve(__dirname, "../../../../docs/portal/plans/2027-planning-template.md"), "utf8")
    .split("\n")
    .map((line) => straight(line.trim())),
);
const allQuestions = PLAN_SECTIONS.flatMap((s) => s.questions);

describe("PLAN_SECTIONS", () => {
  it("has Patrick’s ten sections, numbered 1 to 10, in his order and with his headings", () => {
    expect(PLAN_SECTIONS.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(PLAN_SECTIONS.map((s) => s.key)).toEqual([
      "profile",
      "purpose",
      "goals",
      "months",
      "calendar",
      "people",
      "budget",
      "events",
      "experience",
      "accountability",
    ]);
    for (const section of PLAN_SECTIONS) {
      expect(templateLines, `section ${section.number}`).toContain(`${section.number}. ${straight(section.title)}`);
    }
  });

  it("takes every question label from a line of Patrick’s template", () => {
    for (const q of allQuestions) {
      expect(templateLines, q.id).toContain(straight(q.label));
    }
  });

  it("takes every part label of goals, quarters and measures from the template", () => {
    for (const [id, parts] of Object.entries(QUESTION_PARTS)) {
      for (const part of parts) expect(templateLines, `${id}.${part.key}`).toContain(straight(part.label));
    }
  });

  it("takes the event card fields from Patrick’s companion form, 13 of them", () => {
    expect(EVENT_CARD_FIELDS).toHaveLength(13);
    for (const field of EVENT_CARD_FIELDS) expect(templateLines, field.key).toContain(field.label);
    expect(EVENT_CARD_FIELDS.find((f) => f.key === "date")?.kind).toBe("date");
  });

  it("doesn’t ask ministry (Q1), other name (Q2), stage (Q8) or submission date (Q83)", () => {
    const labels = allQuestions.map((q) => q.label);
    expect(labels).not.toContain("Ministry or department");
    expect(labels).not.toContain("Other ministry/department name");
    expect(labels).not.toContain("Submission stage: Initial / Revised / Final");
    expect(labels).not.toContain("Submission date");
  });

  it("has unique question ids, each one a key of the content schema, and the reverse", () => {
    const ids = allQuestions.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(Object.keys(planContentSchema.shape).sort());
  });

  it("runs the month labels from January: Consecration to December: Prophetic", () => {
    const months = PLAN_SECTIONS[3].questions.filter((q) => q.kind === "long").slice(0, 12);
    expect(months.map((q) => q.label)).toEqual([
      "January: Consecration",
      "February: Love & Missions",
      "March: Life Management",
      "April: Relationship",
      "May: Health",
      "June: Evangelism",
      "July: Faith",
      "August: Family",
      "September: Outreach",
      "October: Leadership",
      "November: Worship",
      "December: Prophetic",
    ]);
    for (const q of months) expect(q.help).toMatch(/^Include: proposed activity\/contribution/);
  });

  it("offers exactly Patrick’s six support teams for each quarter", () => {
    const quarters = allQuestions.filter((q) => q.kind === "quarters");
    expect(quarters).toHaveLength(4);
    for (const q of quarters) {
      expect(q.choices).toEqual([
        "Operations",
        "Events",
        "Media",
        "Administration",
        "Other",
        "No additional support required",
      ]);
    }
  });

  it("offers exactly Patrick’s eight funding sources on budget lines", () => {
    const budget = allQuestions.find((q) => q.kind === "budgetLines");
    expect(budget?.choices).toEqual([
      "KCLC budget",
      "Fundraising",
      "Sponsorship",
      "Participant/registration fees",
      "Donation/designated gift",
      "Shared ministry cost",
      "To be confirmed",
      "Other",
    ]);
  });

  it("offers the builder’s review frequencies on the measures", () => {
    const measures = allQuestions.filter((q) => q.kind === "measures");
    expect(measures).toHaveLength(3);
    for (const q of measures) expect(q.choices).toEqual(["Weekly", "Monthly", "Quarterly", "Twice a year", "Yearly"]);
  });
});

describe("visibleQuestions", () => {
  const people = PLAN_SECTIONS[5];
  const budget = PLAN_SECTIONS[6];
  const events = PLAN_SECTIONS[7];
  const ids = (qs: { id: string }[]) => qs.map((q) => q.id);

  it("shows volunteer details for Yes and Unsure, not for No", () => {
    expect(ids(visibleQuestions(people, { volunteersNeeded: "Yes" }))).toContain("volunteerNeeds");
    expect(ids(visibleQuestions(people, { volunteersNeeded: "Unsure" }))).toContain("volunteerNeeds");
    expect(ids(visibleQuestions(people, { volunteersNeeded: "No" }))).not.toContain("volunteerNeeds");
    expect(ids(visibleQuestions(people, { volunteersNeeded: "No" }))).toContain("training");
  });

  it("shows safeguarding details for Yes and To be confirmed, not for No", () => {
    expect(ids(visibleQuestions(people, { safeguarding: "Yes" }))).toContain("safeguardingProcess");
    expect(ids(visibleQuestions(people, { safeguarding: "To be confirmed" }))).toContain("safeguardingProcess");
    expect(ids(visibleQuestions(people, { safeguarding: "No" }))).not.toContain("safeguardingProcess");
    expect(ids(visibleQuestions(people, { safeguarding: "No" }))).toContain("coordination");
  });

  it("shows the budget details for Yes and TBD, and skips them for No", () => {
    expect(ids(visibleQuestions(budget, { spending: "Yes" }))).toEqual(["spending", "budgetLines", "alternatives"]);
    expect(ids(visibleQuestions(budget, { spending: "TBD" }))).toEqual(["spending", "budgetLines", "alternatives"]);
    expect(ids(visibleQuestions(budget, { spending: "No" }))).toEqual(["spending"]);
  });

  it("shows event cards only for Yes", () => {
    expect(ids(visibleQuestions(events, { events: "Yes" }))).toEqual(["events", "eventCards"]);
    expect(ids(visibleQuestions(events, { events: "No" }))).toEqual(["events"]);
  });

  it("hides branch questions until the branch question is answered", () => {
    expect(ids(visibleQuestions(budget, {}))).toEqual(["spending"]);
    expect(ids(visibleQuestions(events, {}))).toEqual(["events"]);
  });
});
