import { createHmac, timingSafeEqual } from "node:crypto";
import { PASS_LIFETIME_MS } from "./upload-pass-shared";

export { PASS_LIFETIME_MS, passExpiry } from "./upload-pass-shared";

/**
 * A short-lived signed pass the browser earns by passing Turnstile once.
 * One form can upload up to 7 files and each asks for its own upload token,
 * but a Turnstile token is single use, so the pass carries the check across.
 * Format: `<expiry ms>.<hex HMAC-SHA256>`. The signature covers the client IP,
 * so a pass can't be shared across connections. Server-side only.
 */
const sign = (expiry: number, ip: string, secret: string) =>
  createHmac("sha256", secret).update(`kclc-upload-pass:${expiry}:${ip}`).digest("hex");

/** True when Turnstile is configured, so upload tokens need a pass. */
export function uploadPassRequired(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY);
}

/** Key that signs passes: a dedicated secret, falling back to the Turnstile secret. */
export function uploadPassSecret(): string {
  return process.env.UPLOAD_PASS_SECRET || process.env.TURNSTILE_SECRET_KEY || "";
}

export function issueUploadPass(secret: string, ip: string, now: number = Date.now()): string {
  const expiry = now + PASS_LIFETIME_MS;
  return `${expiry}.${sign(expiry, ip, secret)}`;
}

export function isValidUploadPass(
  pass: string | null | undefined,
  secret: string,
  ip: string,
  now: number = Date.now(),
): boolean {
  if (!pass || !secret) return false;
  const match = /^(\d{1,16})\.([0-9a-f]{64})$/.exec(pass);
  if (!match) return false;
  const expiry = Number(match[1]);
  if (expiry <= now || expiry > now + PASS_LIFETIME_MS) return false;
  const given = Buffer.from(match[2], "hex");
  const expected = Buffer.from(sign(expiry, ip, secret), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
