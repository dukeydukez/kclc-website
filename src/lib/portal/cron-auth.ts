import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cronSecret } from "./env";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * `Authorization: Bearer <secret>`, checked in constant time. Hashing first
 * gives equal-length buffers whatever was sent. A null secret: always false.
 */
export function bearerMatches(request: Request, secret: string | null): boolean {
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

/** Vercel Cron's `Authorization: Bearer <CRON_SECRET>`. Unset or too-short secret: always false. */
export function isCronAuthorized(request: Request): boolean {
  return bearerMatches(request, cronSecret());
}
