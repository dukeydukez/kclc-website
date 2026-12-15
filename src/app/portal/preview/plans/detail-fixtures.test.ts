import { describe, expect, it, vi } from "vitest";
import { planContentSchema } from "@/lib/portal/plans/content";
import { planPageView } from "@/lib/portal/plans/detail";
import { PLAN_SECTIONS } from "@/lib/portal/plans/questions";
import { readiness } from "@/lib/portal/plans/readiness";
import { type EditorState, PARTLY, type ReaderState, SUBMITTED, previewEditorPlan, previewReaderPlan } from "./detail-fixtures";

vi.mock("server-only", () => ({}));

const EDITOR: EditorState[] = ["blank", "budget", "restore", "stale", "entering", "leadonly", "conflict", "revising"];
const READER: ReaderState[] = ["reviewer", "revising", "entered", "final", "approver", "reopen", "aal1", "tabs"];

describe("plan preview fixtures", () => {
  it("keeps every content block valid against the plan schema", () => {
    for (const c of [PARTLY, SUBMITTED]) expect(planContentSchema.safeParse(c).success).toBe(true);
  });

  it("leaves the partly filled draft with section 1 done and the budget answered but other answers open", () => {
    const open = new Set(readiness(PARTLY).missing.map((m) => m.section));
    expect(open.has(1)).toBe(false);
    expect(open.has(7)).toBe(false);
    expect(open.size).toBeGreaterThan(3);
    expect(PLAN_SECTIONS.map((s) => s.number)).toContain(7);
  });

  it("names the same leader in section 1 and the sign-off", () => {
    expect(SUBMITTED.leaderName).toBe(SUBMITTED.leader);
  });

  it("dates the revised plan apart from the initial one", () => {
    expect(previewReaderPlan("reviewer").latestSnapshot?.submittedAt).toBe("2027-01-11T16:30:00Z");
    expect(previewReaderPlan("approver").latestSnapshot?.submittedAt).toBe("2027-01-30T16:30:00Z");
  });

  it("gives the submitted plan nothing left to answer", () => {
    expect(readiness(SUBMITTED).missing).toEqual([]);
  });

  it.each(EDITOR)("editor state %s opens the editor", (state) => {
    const { plan, entering } = previewEditorPlan(state);
    expect(planPageView(plan.viewer, entering ? "enter" : undefined, plan.latestSnapshot !== null)).toBe(entering ? "enter" : "edit");
  });

  it("shows the lead-only hint to a member who is not the lead", () => {
    expect(previewEditorPlan("leadonly").plan.viewer.submitsPlan).toBe(false);
    expect(previewEditorPlan("blank").plan.viewer.submitsPlan).toBe(true);
  });

  it.each(READER)("reader state %s opens the reader", (state) => {
    const plan = previewReaderPlan(state);
    const view = planPageView(plan.viewer, state === "tabs" ? "submitted" : undefined, plan.latestSnapshot !== null);
    expect(view).toBe("read");
  });

  it("carries the viewer flags each reader state is there to show", () => {
    expect(previewReaderPlan("approver").viewer.canFinalize).toBe(true);
    expect(previewReaderPlan("reopen").viewer.canReopen).toBe(true);
    expect(previewReaderPlan("aal1").viewer.needsSecondSignIn).toBe(true);
    expect(previewReaderPlan("entered").viewer.canEnter).toBe(true);
    expect(previewReaderPlan("entered").latestSnapshot?.enteredForMinistry).toBe(true);
    expect(previewReaderPlan("final").round).toBe("final");
    expect(previewReaderPlan("revising").viewer.canReview).toBe(true);
    expect(previewReaderPlan("revising").reviewState).toBe("revising");
  });
});
