import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cronSecret } from "./env";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Vercel Cron's `Authorization: Bearer <CRON_SECRET>`, checked in constant
 * time. Hashing first gives equal-length buffers whatever was sent. Unset or
 * too-short secret: always false.
 */
export function isCronAuthorized(request: Request): boolean {
  const secret = cronSecret();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
