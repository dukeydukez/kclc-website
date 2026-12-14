import { describe, expect, it } from "vitest";
import { LEAD_TIME_DAYS, needsLeadTimeFlag } from "./lead-time";

const NOW = new Date("2027-03-01T15:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const daysOut = (n: number) => new Date(NOW.getTime() + n * DAY);

describe("needsLeadTimeFlag", () => {
  it("Media event 20 days out flags, 22 days out doesn't", () => {
    expect(needsLeadTimeFlag({ startsAt: daysOut(20), supportTeams: ["media"] }, NOW)).toBe(true);
    expect(needsLeadTimeFlag({ startsAt: daysOut(22), supportTeams: ["media"] }, NOW)).toBe(false);
  });

  it("Events support flags too", () => {
    expect(needsLeadTimeFlag({ startsAt: daysOut(5), supportTeams: ["events"] }, NOW)).toBe(true);
  });

  it("Operations-only never flags", () => {
    expect(needsLeadTimeFlag({ startsAt: daysOut(1), supportTeams: ["operations"] }, NOW)).toBe(false);
    expect(needsLeadTimeFlag({ startsAt: daysOut(1), supportTeams: [] }, NOW)).toBe(false);
  });

  it("flags under 21 days only, and not events already started", () => {
    expect(LEAD_TIME_DAYS).toBe(21);
    expect(needsLeadTimeFlag({ startsAt: daysOut(21), supportTeams: ["media"] }, NOW)).toBe(false);
    expect(needsLeadTimeFlag({ startsAt: daysOut(-1), supportTeams: ["media"] }, NOW)).toBe(false);
  });
});
