import { describe, expect, it } from "vitest";
import { countPriorities } from "./priorities";

type Item = Parameters<typeof countPriorities>[0][number];
const item = (priority: string | null, dayKeys: string[], status: Item["status"] = "confirmed"): Item => ({ priority, dayKeys, status });

describe("countPriorities", () => {
  it("returns all three priorities in order, zero when none are tagged", () => {
    expect(countPriorities([], "2027-03")).toEqual([
      { priority: "Manifest Growth", count: 0 },
      { priority: "Manifest Provision", count: 0 },
      { priority: "Manifest Impact", count: 0 },
    ]);
  });

  it("counts each occurrence of a series in the month once", () => {
    const weekly = ["2027-03-03", "2027-03-10", "2027-03-17", "2027-03-24", "2027-03-31"].map((d) => item("Manifest Provision", [d]));
    const counts = countPriorities([...weekly, item("Manifest Impact", ["2027-03-06"]), item(null, ["2027-03-06"])], "2027-03");
    expect(counts.map((c) => c.count)).toEqual([0, 5, 1]);
  });

  it("ignores grid days from the months either side", () => {
    const counts = countPriorities([item("Manifest Growth", ["2027-02-28"]), item("Manifest Growth", ["2027-04-01"]), item("Manifest Growth", ["2027-03-01"])], "2027-03");
    expect(counts[0].count).toBe(1);
  });

  it("counts an all-day event that runs into the month once, on any day it shows on", () => {
    const counts = countPriorities([item("Manifest Impact", ["2027-02-27", "2027-02-28", "2027-03-01", "2027-03-02"])], "2027-03");
    expect(counts[2].count).toBe(1);
  });

  it("leaves declined events out, as the calendar hides them by default", () => {
    const counts = countPriorities([item("Manifest Impact", ["2027-03-06"], "declined"), item("Manifest Impact", ["2027-03-06"], "proposed")], "2027-03");
    expect(counts[2].count).toBe(1);
  });
});
