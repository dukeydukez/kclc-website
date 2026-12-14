import { describe, expect, it } from "vitest";
import { groupByDay, latestUnseen } from "./view";
import type { PortalChange } from "./entries";

const e = (at: string, title = at): PortalChange => ({ at, title, body: "x" });

describe("groupByDay", () => {
  it("groups by Toronto day, newest group first", () => {
    const groups = groupByDay([
      e("2026-12-15T00:10:00-05:00"),
      e("2026-12-14T23:30:00-05:00"),
      e("2026-12-14T09:00:00-05:00"),
    ]);
    expect(groups.map((g) => [g.day, g.label, g.items.length])).toEqual([
      ["2026-12-15", "December 15, 2026", 1],
      ["2026-12-14", "December 14, 2026", 2],
    ]);
    expect(groups[1].items[0].at).toBe("2026-12-14T23:30:00-05:00");
  });
});

describe("groupByDay askedCount", () => {
  it("counts asked entries per day", () => {
    const groups = groupByDay([
      { ...e("2026-12-15T10:00:00-05:00"), asked: true },
      { ...e("2026-12-15T09:00:00-05:00"), asked: true },
      e("2026-12-15T08:00:00-05:00"),
      e("2026-12-14T09:00:00-05:00"),
    ]);
    expect(groups.map((g) => g.askedCount)).toEqual([2, 0]);
  });
});

describe("latestUnseen", () => {
  const list = [e("2026-12-14T18:00:00-05:00"), e("2026-12-14T09:00:00-05:00")];
  it("returns the newest entry after since", () => {
    expect(latestUnseen(list, new Date("2026-12-14T10:00:00-05:00"))).toBe(list[0]);
  });
  it("is strictly after", () => {
    expect(latestUnseen(list, new Date("2026-12-14T18:00:00-05:00"))).toBeNull();
  });
});
