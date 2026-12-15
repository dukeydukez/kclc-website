import { describe, expect, it } from "vitest";
import { PLAN_REVIEW_STATES, PLAN_STATUSES, PLAN_STATUS_KEYS, planReviewStateLabel, planStatusLabel } from "./statuses";

describe("PLAN_STATUSES", () => {
  it("statuses are exactly Not started, Initial, Revised, Final in order", () => {
    expect(PLAN_STATUSES.map((s) => s.label)).toEqual(["Not started", "Initial", "Revised", "Final"]);
    expect(PLAN_STATUS_KEYS).toEqual(["not_started", "initial", "revised", "final"]);
  });

  it("labels every status in words", () => {
    expect(planStatusLabel("not_started")).toBe("Not started");
    expect(planStatusLabel("final")).toBe("Final");
  });
});

describe("PLAN_REVIEW_STATES", () => {
  it("review states are exactly Draft, With reviewers, Revising in order", () => {
    expect(PLAN_REVIEW_STATES.map((s) => s.label)).toEqual(["Draft", "With reviewers", "Revising"]);
    expect(planReviewStateLabel("with_reviewers")).toBe("With reviewers");
    expect(planReviewStateLabel("revising")).toBe("Revising");
  });
});
