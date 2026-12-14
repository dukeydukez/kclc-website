import { describe, expect, it } from "vitest";
import { PLAN_STATUSES, PLAN_STATUS_KEYS, planStatusLabel } from "./statuses";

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
