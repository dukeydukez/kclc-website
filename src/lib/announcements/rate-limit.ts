/**
 * Best-effort, per-instance rate limiter. Serverless instances don't share
 * memory, so this slows casual abuse rather than guaranteeing a limit.
 */
const WINDOW_MS = 60 * 60 * 1000;

const hits = new Map<string, readonly number[]>();

export function allowRequest(key: string, limit: number, now: number = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  hits.set(key, [...recent, now]);
  return true;
}

/**
 * The visitor's IP. Vercel overwrites x-forwarded-for, so it can't be spoofed there;
 * behind any other proxy, re-check this before trusting it (rate limits and upload passes use it).
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
