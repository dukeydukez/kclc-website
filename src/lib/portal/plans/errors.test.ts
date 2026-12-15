import { describe, expect, it } from "vitest";
import { CONFLICT, LOCKED, NOT_YOURS, mapPlanError } from "./errors";

const GENERIC = "Something went wrong. Please try again.";

describe("mapPlanError", () => {
  it("maps each refusal the plan RPCs raise to its copy", () => {
    expect(mapPlanError({ code: "40001", message: "plan changed elsewhere" })).toBe(
      "Someone else changed this plan since you opened it. Your text is kept on this device. Reload to see their changes.",
    );
    expect(mapPlanError({ code: "42501", message: "you cannot change this plan" })).toBe("You can’t change this plan.");
    expect(mapPlanError({ code: "42501", message: "you cannot comment on this plan" })).toBe("You can’t change this plan.");
    expect(mapPlanError({ code: "55000", message: "plan is final" })).toBe("This plan is Final. Ask the pastor if it needs to change.");
    expect(mapPlanError({ code: "55000", message: "plan is not changed" })).toBe(
      "You’ve already submitted this version. Make a change, then submit again.",
    );
    expect(mapPlanError({ code: "55000", message: "plan is not final" })).toBe("This plan isn’t Final.");
    expect(mapPlanError({ code: "22001", message: "plan is too large" })).toBe(
      "This plan is too long to save. Shorten the longest answers and try again.",
    );
  });

  it("exports the shared lines the screens compare against", () => {
    expect(CONFLICT).toBe(mapPlanError({ code: "40001" }));
    expect(LOCKED).toBe(mapPlanError({ code: "55000", message: "plan is final" }));
    expect(NOT_YOURS).toBe(mapPlanError({ code: "42501" }));
  });

  it("maps every other refusal, and anything that isn't a database error, to the generic line", () => {
    for (const message of ["plan is not submitted", "snapshot is not the latest", "ministry does not write a plan", "something new"]) {
      expect(mapPlanError({ code: "55000", message })).toBe(GENERIC);
    }
    expect(mapPlanError({ code: "22023", message: "invalid argument" })).toBe(GENERIC);
    expect(mapPlanError({ code: "23514", message: "replies go one level deep" })).toBe(GENERIC);
    expect(mapPlanError(new Error("boom"))).toBe(GENERIC);
    expect(mapPlanError(null)).toBe(GENERIC);
  });
});
