import { describe, expect, it } from "vitest";
import { type PlanRow, buildPlanBoard, lastChangeLabel, planSummary } from "./legacy-view";

const row = (over: Partial<PlanRow> = {}): PlanRow => ({
  ministryId: "m1",
  ministryName: "Youth",
  status: "not_started",
  updatedAt: null,
  updatedByName: null,
  file: null,
  editable: true,
  hasFolder: true,
  fileChoices: [],
  ...over,
});

describe("planSummary", () => {
  it("planSummary counts each status and includes zeros", () => {
    const rows = [row(), row({ status: "initial" }), row({ status: "initial" }), row({ status: "final" })];
    expect(planSummary(rows)).toEqual({ not_started: 1, initial: 2, revised: 0, final: 1 });
    expect(planSummary([])).toEqual({ not_started: 0, initial: 0, revised: 0, final: 0 });
  });
});

describe("lastChangeLabel", () => {
  it("reads Month Day, Year in Toronto, or No changes yet", () => {
    expect(lastChangeLabel(null)).toBe("No changes yet");
    // 11:30 PM in Toronto on December 14 is already December 15 in UTC.
    expect(lastChangeLabel("2026-12-15T04:30:00Z")).toBe("December 14, 2026");
  });
});

describe("buildPlanBoard", () => {
  const raw = {
    ministries: [
      { id: "m2", name: "Worship", sort_order: 2 },
      { id: "m1", name: "Youth", sort_order: 1 },
      { id: "m3", name: "Outreach", sort_order: 3 },
    ],
    plans: [
      { ministry_id: "m1", status: "revised" as const, file_id: "f1", updated_at: "2026-12-10T15:00:00Z", updated_by: "p1" },
      { ministry_id: "m2", status: "not_started" as const, file_id: null, updated_at: null, updated_by: null },
      // An archived ministry's plan: left off the board.
      { ministry_id: "gone", status: "final" as const, file_id: null, updated_at: null, updated_by: null },
    ],
    folders: [
      { id: "fo1", ministry_id: "m1" },
      { id: "fo3", ministry_id: "m3" },
    ],
    files: [
      { id: "f2", name: "Youth budget.xlsx", folder_id: "fo1" },
      { id: "f1", name: "Youth plan.pdf", folder_id: "fo1" },
    ],
    people: [{ id: "p1", full_name: "Ada Mensah" }],
    leadOf: ["m1"],
    leadership: false,
    formUrl: null,
  };

  it("keeps active ministries with a plan row, in sort order, and shapes each row", () => {
    const board = buildPlanBoard(raw);
    expect(board.rows.map((r) => r.ministryId)).toEqual(["m1", "m2"]);
    expect(board.canSeeAll).toBe(false);
    expect(board.formUrl).toBeNull();
    expect(board.rows[0]).toEqual({
      ministryId: "m1",
      ministryName: "Youth",
      status: "revised",
      updatedAt: "2026-12-10T15:00:00Z",
      updatedByName: "Ada Mensah",
      file: { id: "f1", name: "Youth plan.pdf" },
      editable: true,
      hasFolder: true,
      fileChoices: [
        { id: "f2", name: "Youth budget.xlsx" },
        { id: "f1", name: "Youth plan.pdf" },
      ],
    });
  });

  it("marks a ministry with no folder and leaves rows the caller doesn't lead read-only", () => {
    const board = buildPlanBoard(raw);
    expect(board.rows[1]).toMatchObject({ ministryId: "m2", hasFolder: false, editable: false, fileChoices: [], file: null });
  });

  it("lets leadership edit every row and see the whole board", () => {
    const board = buildPlanBoard({ ...raw, leadOf: [], leadership: true, formUrl: "https://forms.example/plan" });
    expect(board.canSeeAll).toBe(true);
    expect(board.rows.every((r) => r.editable)).toBe(true);
    expect(board.formUrl).toBe("https://forms.example/plan");
  });

  it("names a file the caller can't list and a former member without dropping them", () => {
    const board = buildPlanBoard({
      ...raw,
      plans: [{ ministry_id: "m1", status: "initial" as const, file_id: "hidden", updated_at: "2026-12-10T15:00:00Z", updated_by: "gone" }],
    });
    expect(board.rows[0].file).toEqual({ id: "hidden", name: "A file you can’t open" });
    expect(board.rows[0].fileChoices[0]).toEqual({ id: "hidden", name: "A file you can’t open" });
    expect(board.rows[0].updatedByName).toBe("A former member");
  });
});
