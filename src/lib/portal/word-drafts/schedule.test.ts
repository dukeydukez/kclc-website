import { describe, expect, it } from "vitest";
import { isReminderTime } from "./schedule";

describe("isReminderTime", () => {
  it.each([
    ["EST Tuesday 14:00 UTC is 9 AM", "2026-12-22T14:00:00Z", true],
    ["EDT Tuesday 13:00 UTC is 9 AM", "2027-06-15T13:00:00Z", true],
    ["EST Tuesday 13:00 UTC is 8 AM", "2026-12-22T13:00:00Z", false],
    ["EST Tuesday 15:00 UTC is 10 AM", "2026-12-22T15:00:00Z", false],
    ["EDT Tuesday 12:00 UTC is 8 AM", "2027-06-15T12:00:00Z", false],
    ["EDT Tuesday 14:00 UTC is 10 AM", "2027-06-15T14:00:00Z", false],
    ["Monday at 9 AM EST", "2026-12-21T14:00:00Z", false],
    ["Wednesday at 9 AM EST", "2026-12-23T14:00:00Z", false],
  ])("%s", (_name, iso, expected) => {
    expect(isReminderTime(new Date(iso))).toBe(expected);
  });
});
