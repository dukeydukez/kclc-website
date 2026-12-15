import { describe, expect, it } from "vitest";
import {
  DRAFT_LABEL,
  type PlanBoardRaw,
  buildPlanBoard,
  canEnterPlan,
  isLate,
  nextPlanDateLine,
  openCommentCount,
  openCommentsLabel,
  planDatesView,
  planLabel,
} from "./view";

const NO_DATES = { initial_due: null, revised_due: null, board_signoff: null };

describe("planLabel", () => {
  it("says in plain words where the plan is and who has it", () => {
    expect(planLabel("not_started", "draft")).toBe("Not started");
    // A saved draft that hasn't been submitted is work in progress, not untouched.
    expect(planLabel("not_started", "draft", true)).toBe("Draft in progress");
    expect(planLabel("not_started", "draft", true)).toBe(DRAFT_LABEL);
    expect(planLabel("initial", "revising", true)).toBe("Revising initial plan");
    expect(planLabel("initial", "with_reviewers")).toBe("Initial plan with reviewers");
    expect(planLabel("initial", "revising")).toBe("Revising initial plan");
    expect(planLabel("revised", "with_reviewers")).toBe("Revised plan with reviewers");
    expect(planLabel("revised", "revising")).toBe("Reworking revised plan");
  });

  it("reads just Final once a plan is locked", () => {
    expect(planLabel("final", "with_reviewers")).toBe("Final");
  });
});

describe("planDatesView", () => {
  it("shows Dates to come from Operations when no date is set", () => {
    expect(planDatesView(NO_DATES)).toEqual({ set: false, lines: ["Dates to come from Operations"] });
    expect(planDatesView(null)).toEqual({ set: false, lines: ["Dates to come from Operations"] });
  });

  it("formats each set date as Month D, YYYY in Toronto", () => {
    expect(planDatesView({ ...NO_DATES, initial_due: "2027-01-11" })).toEqual({
      set: true,
      lines: ["Initial plans due January 11, 2027"],
    });
    expect(planDatesView({ initial_due: "2027-01-11", revised_due: "2027-02-01", board_signoff: "2027-03-07" }).lines).toEqual([
      "Initial plans due January 11, 2027",
      "Revised plans due February 1, 2027",
      "Board sign-off March 7, 2027",
    ]);
  });
});

describe("isLate", () => {
  // 11 PM in Toronto on January 11 is already January 12 in UTC.
  const lastHourOfDueDay = new Date("2027-01-12T04:00:00Z");
  const dayAfter = new Date("2027-01-12T05:30:00Z");

  it("is false on or before the Initial due date", () => {
    expect(isLate("not_started", "2027-01-11", new Date("2027-01-10T15:00:00Z"))).toBe(false);
    expect(isLate("not_started", "2027-01-11", lastHourOfDueDay)).toBe(false);
  });

  it("is true after the due date only while the plan is Not started", () => {
    expect(isLate("not_started", "2027-01-11", dayAfter)).toBe(true);
    expect(isLate("initial", "2027-01-11", dayAfter)).toBe(false);
    expect(isLate("final", "2027-01-11", dayAfter)).toBe(false);
  });

  it("is false while no Initial due date is set", () => {
    expect(isLate("not_started", null, dayAfter)).toBe(false);
  });
});

describe("openCommentCount", () => {
  it("counts unresolved top-level comments only", () => {
    const comments = [
      { parent_id: null, kind: "comment" as const, resolved_at: null },
      { parent_id: null, kind: "comment" as const, resolved_at: null },
      { parent_id: null, kind: "comment" as const, resolved_at: "2026-12-20T15:00:00Z" },
      { parent_id: "c1", kind: "comment" as const, resolved_at: null },
      { parent_id: null, kind: "offline_note" as const, resolved_at: null },
    ];
    expect(openCommentCount(comments)).toBe(2);
    expect(openCommentCount([])).toBe(0);
  });
});

describe("openCommentsLabel", () => {
  it("reads one comment, or several", () => {
    expect(openCommentsLabel(0)).toBe("No open comments");
    expect(openCommentsLabel(1)).toBe("1 open comment");
    expect(openCommentsLabel(3)).toBe("3 open comments");
  });
});

describe("buildPlanBoard", () => {
  const raw: PlanBoardRaw = {
    ministries: [
      { id: "m2", name: "Worship", sort_order: 2 },
      { id: "m1", name: "Youth", sort_order: 1 },
      { id: "m3", name: "Outreach", sort_order: 3 },
    ],
    plans: [
      { ministry_id: "m1", status: "initial", review_state: "with_reviewers", submitted_at: "2026-12-20T15:00:00Z" },
      { ministry_id: "m2", status: "not_started", review_state: "draft", submitted_at: null },
      { ministry_id: "m3", status: "revised", review_state: "revising", submitted_at: "2027-01-20T15:00:00Z" },
    ],
    latest: [
      { ministry_id: "m1", content: { spending: "Yes", budgetLines: [{ costCents: 120050 }, { costCents: 5000 }] } },
      { ministry_id: "m3", content: { spending: "No", budgetLines: [{ costCents: 999 }] } },
    ],
    comments: [
      { ministry_id: "m1", parent_id: null, kind: "comment", resolved_at: null },
      { ministry_id: "m1", parent_id: "x", kind: "comment", resolved_at: null },
      { ministry_id: "m3", parent_id: null, kind: "comment", resolved_at: "2027-01-21T15:00:00Z" },
    ],
    dates: { ...NO_DATES, initial_due: "2027-01-11" },
  };

  it("shapes one row per ministry in sort order", () => {
    const board = buildPlanBoard(raw, new Date("2027-01-15T15:00:00Z"));
    expect(board.dates).toEqual({ set: true, lines: ["Initial plans due January 11, 2027"] });
    expect(board.rows.map((r) => r.ministryId)).toEqual(["m1", "m2", "m3"]);
    expect(board.rows[0]).toEqual({
      ministryId: "m1",
      name: "Youth",
      round: "initial",
      reviewState: "with_reviewers",
      label: "Initial plan with reviewers",
      lastSubmittedAt: "2026-12-20T15:00:00Z",
      openComments: 1,
      budgetCents: 125050,
      late: false,
      progress: { done: 0, total: 10, sections: Array(10).fill(false) },
      draftSavedAt: null,
      canEnter: false,
    });
  });

  it("takes the budget from the latest snapshot and marks an unstarted plan late", () => {
    const board = buildPlanBoard(raw, new Date("2027-01-15T15:00:00Z"));
    expect(board.rows[1]).toMatchObject({ ministryId: "m2", budgetCents: null, openComments: 0, late: true, lastSubmittedAt: null });
    // Spending No: the snapshot's budget lines are hidden, so the total is 0.
    expect(board.rows[2]).toMatchObject({ ministryId: "m3", budgetCents: 0, openComments: 0, late: false });
  });

  it("leaves off a ministry whose plan row the caller can't read", () => {
    const board = buildPlanBoard({ ...raw, plans: raw.plans.filter((p) => p.ministry_id !== "m2") }, new Date("2027-01-15T15:00:00Z"));
    expect(board.rows.map((r) => r.ministryId)).toEqual(["m1", "m3"]);
  });
});

describe("nextPlanDateLine", () => {
  const all = { initial_due: "2027-01-11", revised_due: "2027-02-01", board_signoff: "2027-03-07" };

  it("is the next date on or after today in Toronto", () => {
    expect(nextPlanDateLine(all, new Date("2026-12-20T15:00:00Z"))).toBe("Initial plans due January 11, 2027");
    // 11 PM in Toronto on January 11 is still the due day.
    expect(nextPlanDateLine(all, new Date("2027-01-12T04:00:00Z"))).toBe("Initial plans due January 11, 2027");
    expect(nextPlanDateLine(all, new Date("2027-01-12T05:30:00Z"))).toBe("Revised plans due February 1, 2027");
  });

  it("skips dates that aren't set, and keeps the last once all have passed", () => {
    expect(nextPlanDateLine({ ...NO_DATES, board_signoff: "2027-03-07" }, new Date("2026-12-20T15:00:00Z"))).toBe("Board sign-off March 7, 2027");
    expect(nextPlanDateLine(all, new Date("2027-04-01T15:00:00Z"))).toBe("Board sign-off March 7, 2027");
  });

  it("is Dates to come from Operations while none is set", () => {
    expect(nextPlanDateLine(NO_DATES, new Date("2026-12-20T15:00:00Z"))).toBe("Dates to come from Operations");
    expect(nextPlanDateLine(null, new Date("2026-12-20T15:00:00Z"))).toBe("Dates to come from Operations");
  });
});

describe("canEnterPlan", () => {
  const base = { adminAal2: true, member: false, writesPlan: true, round: "initial" as const };

  it("lets an admin at aal2 enter a planning ministry's open plan they're not in", () => {
    expect(canEnterPlan(base)).toBe(true);
  });

  it("refuses without aal2, for their own group, a ministry that doesn't plan, or a Final plan", () => {
    expect(canEnterPlan({ ...base, adminAal2: false })).toBe(false);
    expect(canEnterPlan({ ...base, member: true })).toBe(false);
    expect(canEnterPlan({ ...base, writesPlan: false })).toBe(false);
    expect(canEnterPlan({ ...base, round: "final" })).toBe(false);
  });
});

describe("buildPlanBoard progress", () => {
  const base: PlanBoardRaw = {
    ministries: [
      { id: "m1", name: "Media", sort_order: 1 },
      { id: "m2", name: "Youth", sort_order: 2 },
      { id: "m3", name: "Worship", sort_order: 3 },
    ],
    plans: [
      { ministry_id: "m1", status: "not_started", review_state: "draft", submitted_at: null, draft_saved_at: "2026-12-15T14:30:00Z", content: { leader: "Grace", email: "media@kclcministries.org", datePrepared: "2026-12-15" } },
      { ministry_id: "m2", status: "not_started", review_state: "draft", submitted_at: null, draft_saved_at: null, content: {} },
      { ministry_id: "m3", status: "final", review_state: "with_reviewers", submitted_at: "2027-02-01T15:00:00Z", draft_saved_at: "2027-02-01T14:00:00Z", content: {} },
    ],
    latest: [],
    comments: [],
    dates: NO_DATES,
  };

  it("shows a saved draft as in progress, with the sections done", () => {
    const [media, youth, worship] = buildPlanBoard(base, new Date("2026-12-15T15:00:00Z")).rows;
    expect(media.label).toBe("Draft in progress");
    expect(media.progress).toEqual({ done: 1, total: 10, sections: [true, ...Array(9).fill(false)] });
    expect(media.draftSavedAt).toBe("2026-12-15T14:30:00Z");
    expect(youth.label).toBe("Not started");
    expect(youth.progress).toEqual({ done: 0, total: 10, sections: Array(10).fill(false) });
    // A Final plan is locked and complete: a full bar.
    expect(worship.progress).toEqual({ done: 10, total: 10, sections: Array(10).fill(true) });
  });
});

describe("buildPlanBoard entry links", () => {
  const raw: PlanBoardRaw = {
    ministries: [
      { id: "m1", name: "Youth", sort_order: 1 },
      { id: "m2", name: "Worship", sort_order: 2 },
      { id: "m3", name: "Outreach", sort_order: 3 },
    ],
    plans: [
      { ministry_id: "m1", status: "initial", review_state: "with_reviewers", submitted_at: null },
      { ministry_id: "m2", status: "final", review_state: "with_reviewers", submitted_at: null },
      { ministry_id: "m3", status: "not_started", review_state: "draft", submitted_at: null },
    ],
    latest: [],
    comments: [],
    dates: null,
  };

  it("marks open plans the admin isn't in as enterable when they're at aal2", () => {
    const board = buildPlanBoard({ ...raw, entryRoute: true, memberOf: ["m3"] }, new Date("2026-12-20T15:00:00Z"));
    expect(board.rows.map((r) => [r.ministryId, r.canEnter])).toEqual([
      ["m1", true],
      ["m2", false],
      ["m3", false],
    ]);
  });

  it("marks nothing enterable without the entry route", () => {
    const board = buildPlanBoard(raw, new Date("2026-12-20T15:00:00Z"));
    expect(board.rows.every((r) => !r.canEnter)).toBe(true);
  });
});
