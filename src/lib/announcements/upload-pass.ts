import { createHmac, timingSafeEqual } from "node:crypto";
import { PASS_LIFETIME_MS } from "./upload-pass-shared";

export { PASS_LIFETIME_MS, passExpiry } from "./upload-pass-shared";

/**
 * A short-lived signed pass the browser earns by passing Turnstile once.
 * One form can upload up to 7 files and each asks for its own upload token,
 * but a Turnstile token is single use, so the pass carries the check across.
 * Format: `<expiry ms>.<hex HMAC-SHA256>`. Server-side only.
 */
const sign = (expiry: number, secret: string) =>
  createHmac("sha256", secret).update(`kclc-upload-pass:${expiry}`).digest("hex");

export function issueUploadPass(secret: string, now: number = Date.now()): string {
  const expiry = now + PASS_LIFETIME_MS;
  return `${expiry}.${sign(expiry, secret)}`;
}

export function isValidUploadPass(pass: string | null | undefined, secret: string, now: number = Date.now()): boolean {
  if (!pass) return false;
  const match = /^(\d{1,16})\.([0-9a-f]{64})$/.exec(pass);
  if (!match) return false;
  const expiry = Number(match[1]);
  if (expiry <= now || expiry > now + PASS_LIFETIME_MS) return false;
  const given = Buffer.from(match[2], "hex");
  const expected = Buffer.from(sign(expiry, secret), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
