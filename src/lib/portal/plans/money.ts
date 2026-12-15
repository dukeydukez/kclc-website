// Dollars typed the way people type them, stored as whole cents.

export const MONEY_ERROR = "Enter an amount in dollars, like 1,200." as const;

/** The largest amount a budget line takes: $10,000,000.00. */
export const MAX_CENTS = 1_000_000_000;

export type ParsedDollars = { ok: true; cents: number } | { ok: false; error: typeof MONEY_ERROR };

/**
 * Reads `$1,200.50`, `1200`, `1 200` or `12.5` as cents. A leading `$`, commas and
 * spaces are ignored. Negatives, letters, more than two decimals and amounts over
 * $10,000,000 are refused.
 */
export function parseDollars(input: string): ParsedDollars {
  const cleaned = input.trim().replace(/^\$/, "").replace(/[,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return { ok: false, error: MONEY_ERROR };
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return { ok: false, error: MONEY_ERROR };
  return { ok: true, cents };
}

/** `120050` → `$1,200.50`. */
export function formatDollars(cents: number): string {
  const whole = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = (cents % 100).toString().padStart(2, "0");
  return `$${whole}.${fraction}`;
}
