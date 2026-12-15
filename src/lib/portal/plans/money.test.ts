import { describe, expect, it } from "vitest";
import { formatDollars, parseDollars } from "./money";

const ERROR = { ok: false, error: "Enter an amount in dollars, like 1,200." };

describe("parseDollars", () => {
  it.each([
    ["$1,200.50", 120050],
    ["1200", 120000],
    ["1 200", 120000],
    ["12.5", 1250],
    ["  $0.99 ", 99],
    ["10000000", 1_000_000_000],
    ["1,200", 120000],
    ["1,234,567", 123_456_700],
    [".50", 50],
    ["$.5", 50],
  ])("reads %j as %i cents", (input, cents) => {
    expect(parseDollars(input)).toEqual({ ok: true, cents });
  });

  it.each(["-5", "abc", "", "   ", "10000000.01", "12.345", "1.2.3", "$", "5$", "1,20", "12,00", "1,2,3", ",100", "1200,000", ".", "$.", "12,345,678"])("refuses %j", (input) => {
    expect(parseDollars(input)).toEqual(ERROR);
  });
});

describe("formatDollars", () => {
  it("formats cents with a dollar sign, thousands commas and two decimals", () => {
    expect(formatDollars(120050)).toBe("$1,200.50");
    expect(formatDollars(0)).toBe("$0.00");
    expect(formatDollars(5)).toBe("$0.05");
    expect(formatDollars(1_000_000_000)).toBe("$10,000,000.00");
  });

  it("round-trips with parseDollars", () => {
    expect(parseDollars(formatDollars(123456789))).toEqual({ ok: true, cents: 123456789 });
  });
});
