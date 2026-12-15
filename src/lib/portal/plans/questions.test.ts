import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { planContentSchema } from "./content";
import { BUDGET_LINE_FIELDS, EVENT_CARD_FIELDS, PLAN_SECTIONS, QUESTION_PARTS, visibleQuestions } from "./questions";

// Patrick's template uses straight apostrophes; UI copy uses curly ones.
const straight = (s: string) => s.replace(/’/g, "'");
const templateLines = new Set(
  readFileSync(path.resolve(__dirname, "../../../../docs/portal/plans/2027-planning-template.md"), "utf8")
    .split("\n")
    .map((line) => straight(line.trim())),
);
const allQuestions = PLAN_SECTIONS.flatMap((s) => s.questions);

// Fields Patrick's December 14 Word form asks that the template doesn't (spec §16).
// Their labels use the Word form's wording; they're checked one by one below.
const WORD_FORM_QUESTIONS: Record<string, string> = {
  version: "Version",
  leadOwner: "Ministry lead: owner (name)",
  volunteersOwner: "Volunteers: owner (name)",
  safeguardsOwner: "Children and family safeguards: owner (name)",
  coordinationOwner: "Cross-ministry coordination: owner (name)",
  dateSigned: "Date signed",
  otherMeasure: "Other (describe): target",
};
const DELIVERY_ROWS = ["approvals", "venue", "volunteers", "media", "budget", "followUp"] as const;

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
    for (const q of allQuestions.filter((q) => !(q.id in WORD_FORM_QUESTIONS))) {
      expect(templateLines, q.id).toContain(straight(q.label));
    }
  });

  it("asks the Word form’s extra questions, all optional, in the Word form’s wording", () => {
    for (const [id, label] of Object.entries(WORD_FORM_QUESTIONS)) {
      const q = allQuestions.find((x) => x.id === id);
      expect(q?.label, id).toBe(label);
      expect(q?.required, id).toBe("no");
    }
  });

  it("doesn’t require what the Word form doesn’t ask: phone, risks (Q78), the confirm box (Q84) and the four branch questions", () => {
    for (const id of ["phone", "risks", "confirmed", "volunteersNeeded", "safeguarding", "spending", "events"]) {
      expect(allQuestions.find((q) => q.id === id)?.required, id).toBe("no");
    }
  });

  it("takes every part label of goals, quarters and measures from the template", () => {
    for (const [id, parts] of Object.entries(QUESTION_PARTS)) {
      for (const part of parts.filter((p) => p.key !== "status" && !(id === "otherMeasure" && p.key === "target"))) expect(templateLines, `${id}.${part.key}`).toContain(straight(part.label));
    }
  });

  it("gives each quarter an optional Status of Proposed or Approved", () => {
    for (const n of [1, 2, 3, 4]) {
      const status = QUESTION_PARTS[`quarter${n}`].find((p) => p.key === "status");
      expect(status).toEqual({ key: "status", label: `Q${n} status`, kind: "choice", required: false, choices: ["Proposed", "Approved"] });
    }
  });

  it("takes goal target dates as free text, as the ministry wrote them", () => {
    expect(QUESTION_PARTS.goal1.find((p) => p.key === "targetDate")?.kind).toBe("text");
  });

  it("gives Other (describe) an optional target, review frequency and owner, after its describe text", () => {
    expect(QUESTION_PARTS.otherMeasure.map((p) => [p.key, p.required])).toEqual([
      ["target", false],
      ["frequency", false],
      ["owner", false],
    ]);
    const ids = PLAN_SECTIONS[9].questions.map((q) => q.id);
    expect(ids.indexOf("otherMeasure")).toBe(ids.indexOf("otherIndicator") + 1);
  });

  it("asks for the date signed as text, right after the leader’s typed name", () => {
    const ids = PLAN_SECTIONS[9].questions.map((q) => q.id);
    expect(ids.indexOf("dateSigned")).toBe(ids.indexOf("leaderName") + 1);
    expect(allQuestions.find((q) => q.id === "dateSigned")?.kind).toBe("text");
  });

  it("adds an optional lower-cost alternative to each budget line", () => {
    expect(BUDGET_LINE_FIELDS.find((f) => f.key === "lowerCost")).toEqual({
      key: "lowerCost",
      label: "Lower-cost alternative",
      kind: "text",
      required: false,
    });
  });

  it("takes the event card fields from Patrick’s companion form, 13 of them, plus the Word form’s owner and due date per delivery row", () => {
    const wordForm = new Set(["date", ...DELIVERY_ROWS.flatMap((r) => [`${r}Owner`, `${r}Due`])]);
    expect(EVENT_CARD_FIELDS.filter((f) => !wordForm.has(f.key) || f.key === "date")).toHaveLength(13);
    for (const field of EVENT_CARD_FIELDS.filter((f) => !wordForm.has(f.key))) expect(templateLines, field.key).toContain(field.label);
    expect(EVENT_CARD_FIELDS.find((f) => f.key === "date")).toEqual({
      key: "date",
      label: "Proposed date, time and location",
      kind: "text",
      required: true,
    });
    for (const row of DELIVERY_ROWS) {
      const label = EVENT_CARD_FIELDS.find((f) => f.key === row)?.label;
      expect(EVENT_CARD_FIELDS.find((f) => f.key === `${row}Owner`)).toEqual({
        key: `${row}Owner`,
        label: `${label}: responsible person`,
        kind: "text",
        required: false,
      });
      expect(EVENT_CARD_FIELDS.find((f) => f.key === `${row}Due`)).toEqual({ key: `${row}Due`, label: `${label}: due date`, kind: "text", required: false });
    }
    expect(EVENT_CARD_FIELDS.filter((f) => f.required).map((f) => f.key)).toEqual(["name", "date"]);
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

  it("offers the Word form’s review frequencies on the measures", () => {
    const measures = allQuestions.filter((q) => q.kind === "measures");
    expect(measures.map((q) => q.id)).toEqual(["participation", "milestone", "resources", "otherMeasure"]);
    for (const q of measures) expect(q.choices).toEqual(["Monthly", "Quarterly", "Every two months"]);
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

  it("shows the follow-ups while a branch question is unanswered, since the Word form doesn’t ask it", () => {
    expect(ids(visibleQuestions(budget, {}))).toEqual(["spending", "budgetLines", "alternatives"]);
    expect(ids(visibleQuestions(events, {}))).toEqual(["events", "eventCards"]);
    expect(ids(visibleQuestions(people, {}))).toEqual(expect.arrayContaining(["volunteerNeeds", "safeguardingProcess", "safeguardsOwner"]));
  });

  it("hides the safeguards owner when safeguarding is No", () => {
    expect(ids(visibleQuestions(people, { safeguarding: "No" }))).not.toContain("safeguardsOwner");
  });
});
