/** Upload-pass facts the browser and server both need. No secrets, no Node APIs. */
export const TURNSTILE_ACTION = "announcement";
export const PASS_LIFETIME_MS = 30 * 60 * 1000;

/** The pass's expiry in ms, or 0 if it can't be read. */
export function passExpiry(pass: string): number {
  const match = /^(\d{1,16})\.[0-9a-f]+$/.exec(pass);
  return match ? Number(match[1]) : 0;
}
