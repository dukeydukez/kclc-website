// Response headers for next.config.ts headers(). Pure, so it's unit-tested
// and next.config.ts stays a thin wrapper.
//
// The portal gets a Content-Security-Policy. The public site gets only
// X-Frame-Options: it embeds YouTube, Church Center, Turnstile and Vercel
// Analytics, and a full CSP there is out of scope.
//
// 'unsafe-inline' stays in script-src: Next's App Router inlines its bootstrap
// scripts and the portal doesn't use nonces. frame-ancestors, object-src,
// base-uri and form-action still close clickjacking, plugin and form-hijack
// routes. The Church Center modal script in the root layout is blocked on
// portal pages by design (the portal doesn't use it).

const TURNSTILE = "https://challenges.cloudflare.com";

export type HeaderOptions = {
  /** NEXT_PUBLIC_SUPABASE_URL; the browser talks to it for TOTP, uploads and Realtime, and loads signed profile pictures from it. */
  supabaseUrl: string | undefined;
  /** Next's dev runtime evaluates code, so dev needs 'unsafe-eval'. */
  dev: boolean;
};

export type HeaderRule = { source: string; headers: { key: string; value: string }[] };

/** The https origin of the Supabase URL, or null when it's missing or not https. */
function supabaseOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

/** The same host over wss, for Realtime ("Online now"): an https source isn't reliably taken to cover a WebSocket (Chrome blocked it). */
function realtimeOrigin(origin: string): string {
  return `wss://${new URL(origin).host}`;
}

export function portalContentSecurityPolicy({ supabaseUrl, dev }: HeaderOptions): string {
  const supabase = supabaseOrigin(supabaseUrl);
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["connect-src", supabase ? ["'self'", supabase, realtimeOrigin(supabase)] : ["'self'"]],
    ["img-src", supabase ? ["'self'", "data:", "blob:", supabase] : ["'self'", "data:", "blob:"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), TURNSTILE]],
    ["frame-src", [TURNSTILE]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

export function securityHeaderRules(options: HeaderOptions): HeaderRule[] {
  const portal = [
    { key: "Content-Security-Policy", value: portalContentSecurityPolicy(options) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" },
  ];
  return [
    { source: "/:path*", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    // `:path*` also matches the bare /portal.
    { source: "/portal/:path*", headers: portal },
    { source: "/api/portal/:path*", headers: portal },
  ];
}
