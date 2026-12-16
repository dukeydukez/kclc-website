/**
 * Cloudflare Turnstile server-side check, ported from the Corex site.
 * Research: docs/research/2026-12-06-turnstile-upload-route.md
 */
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 5000;

/**
 * pass: a person. fail: a bot or a bad, spent or expired token.
 * unavailable: Cloudflare couldn't answer (let the member through, logged).
 * skipped: no secret configured (local, or a preview without keys).
 */
export type TurnstileResult = "pass" | "fail" | "unavailable" | "skipped";

type Siteverify = { success: boolean; action?: string; "error-codes"?: string[] };

export async function verifyTurnstile(token: unknown, ip: string, expectedAction: string): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return "skipped";
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return "fail";

  try {
    const res = await fetch(SITEVERIFY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // remoteip is optional; clientIp() gives IPv6 as a "/64" key, not an address, so leave those out.
      body: JSON.stringify({ secret, response: token, ...(ip !== "unknown" && !ip.includes("/") ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error("turnstile: siteverify http error", res.status);
      return "unavailable";
    }
    const data = (await res.json()) as Siteverify;
    const codes = data["error-codes"] ?? [];
    if (codes.includes("internal-error")) return "unavailable";
    if (codes.some((c) => c.includes("input-secret"))) {
      console.error("turnstile: secret rejected", codes);
      return "unavailable";
    }
    // Cloudflare's test keys report no action, so only enforce it when one comes back.
    if (data.success && (!data.action || data.action === expectedAction)) return "pass";
    console.info("turnstile: rejected", codes, data.action);
    return "fail";
  } catch (err) {
    console.error("turnstile: siteverify unreachable", err instanceof Error ? err.name : "unknown");
    return "unavailable";
  }
}
