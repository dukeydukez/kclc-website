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

const HEX_GROUP = /^[0-9a-f]{1,4}$/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** The groups of one side of an IPv6 "::"; an embedded IPv4 tail counts as two groups. */
function ipv6Groups(side: string): string[] | null {
  if (side === "") return [];
  const parts = side.split(":");
  const last = parts[parts.length - 1];
  const groups = IPV4.test(last) ? [...parts.slice(0, -1), "0", "0"] : parts;
  return groups.every((g) => HEX_GROUP.test(g)) ? groups : null;
}

/**
 * IPv6 addresses become their /64 prefix (one home or office network is
 * usually one /64 and can rotate through the rest of it), written as
 * "2001:db8:0:0::/64". An IPv4-mapped address becomes the IPv4 address.
 * IPv4, and anything that doesn't parse, comes back unchanged.
 */
function rateLimitKeyIp(raw: string): string {
  const ip = raw.replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (!ip.includes(":")) return ip;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];

  const halves = ip.split("::");
  if (halves.length > 2) return raw;
  const head = ipv6Groups(halves[0]);
  const tail = halves.length === 2 ? ipv6Groups(halves[1]) : [];
  if (!head || !tail) return raw;
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return raw;
  const groups = [...head, ...Array<string>(missing).fill("0"), ...tail];
  const prefix = groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  return `${prefix.join(":")}::/64`;
}

const firstHop = (value: string | null) => value?.split(",")[0]?.trim() || "";

/**
 * The visitor's IP, for rate limits and upload passes. Order: Vercel's own
 * x-vercel-forwarded-for, then the first hop of x-forwarded-for (Vercel
 * overwrites it, so it can't be spoofed there), then x-real-ip. Behind any
 * other proxy, re-check this before trusting it. IPv6 is collapsed to its /64.
 */
export function clientIp(request: Request): string {
  const ip =
    firstHop(request.headers.get("x-vercel-forwarded-for")) ||
    firstHop(request.headers.get("x-forwarded-for")) ||
    request.headers.get("x-real-ip")?.trim() ||
    "";
  return ip ? rateLimitKeyIp(ip) : "unknown";
}
