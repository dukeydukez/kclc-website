// Response headers for next.config.ts headers(). Pure, so it's unit-tested
// and next.config.ts stays a thin wrapper.
//
// Portal pages: src/proxy.ts sets the CSP per request with a fresh nonce, and
// Next adds that nonce to its own inline bootstrap scripts. 'strict-dynamic'
// then trusts what those scripts load (Turnstile). No 'unsafe-inline' for
// scripts. Portal pages are dynamic (the layout awaits connection()), which a
// nonce needs. The Church Center modal script in the root layout carries no
// nonce, so it's blocked on portal pages by design (the portal doesn't use it).
//
// Portal API: the same policy without a nonce. JSON runs no scripts.
//
// Public site: an allowlist for what it embeds (YouTube, Google Maps, Church
// Center, Turnstile, Vercel Blob uploads). Its pages are static, so no nonce
// is possible and 'unsafe-inline' stays for Next's bootstrap scripts;
// object-src, base-uri, form-action and frame-ancestors still close the
// plugin, base-hijack, form-hijack and clickjacking routes.

const TURNSTILE = "https://challenges.cloudflare.com";

export type HeaderOptions = {
  /** NEXT_PUBLIC_SUPABASE_URL; the browser talks to it for TOTP, uploads and Realtime, and loads signed profile pictures from it. */
  supabaseUrl: string | undefined;
  /** Next's dev runtime evaluates code, so dev needs 'unsafe-eval'. */
  dev: boolean;
  /** Per-request nonce for portal pages (set by src/proxy.ts). Omit for API responses. */
  nonce?: string;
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

function serialize(directives: [string, string[]][]): string {
  return directives.map(([name, values]) => [name, ...values].join(" ")).join("; ");
}

export function portalContentSecurityPolicy({ supabaseUrl, dev, nonce }: HeaderOptions): string {
  const supabase = supabaseOrigin(supabaseUrl);
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["connect-src", supabase ? ["'self'", supabase, realtimeOrigin(supabase)] : ["'self'"]],
    ["img-src", supabase ? ["'self'", "data:", "blob:", supabase] : ["'self'", "data:", "blob:"]],
    [
      "script-src",
      [
        "'self'",
        ...(nonce ? [`'nonce-${nonce}'`, "'strict-dynamic'"] : []),
        ...(dev ? ["'unsafe-eval'"] : []),
        TURNSTILE,
      ],
    ],
    ["frame-src", [TURNSTILE]],
    ["worker-src", ["'self'"]],
    // Inline style attributes (Tailwind arbitrary values, motion) can't carry a nonce.
    ["style-src", ["'self'", "'unsafe-inline'"]],
  ];
  return serialize(directives);
}

const CHURCH_CENTER_SCRIPT = "https://js.churchcenter.com";
const BLOB_UPLOAD_API = "https://vercel.com";
const BLOB_STORE = "https://*.public.blob.vercel-storage.com";

export function publicContentSecurityPolicy({ dev }: Pick<HeaderOptions, "dev">): string {
  return serialize([
    ["default-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), CHURCH_CENTER_SCRIPT, TURNSTILE]],
    ["style-src", ["'self'", "'unsafe-inline'", CHURCH_CENTER_SCRIPT]],
    ["img-src", ["'self'", "data:", "blob:", "https://i.ytimg.com", BLOB_STORE]],
    ["font-src", ["'self'", "data:"]],
    ["media-src", ["'self'", "blob:", BLOB_STORE]],
    ["connect-src", ["'self'", BLOB_UPLOAD_API, BLOB_STORE, TURNSTILE]],
    [
      "frame-src",
      ["https://www.youtube.com", "https://www.youtube-nocookie.com", "https://www.google.com", TURNSTILE, "https://*.churchcenter.com"],
    ],
    ["upgrade-insecure-requests", []],
  ]);
}

/** Everything outside /portal, /api/portal and the portal worker (path-to-regexp). */
const PUBLIC_PATHS = "/:path((?!portal(?:/|$)|api/portal(?:/|$)|portal-sw\\.js$).*)";

export function securityHeaderRules(options: HeaderOptions): HeaderRule[] {
  const sameOrigin = { key: "Referrer-Policy", value: "same-origin" };
  return [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
      ],
    },
    {
      source: PUBLIC_PATHS,
      headers: [
        { key: "Content-Security-Policy", value: publicContentSecurityPolicy(options) },
        // YouTube embeds refuse to play without the page's origin as referrer.
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
    // The portal worker runs under its own response's CSP, never the page's, and is never cached.
    {
      source: "/portal-sw.js",
      headers: [
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        sameOrigin,
      ],
    },
    // `:path*` also matches the bare /portal. Its CSP comes from src/proxy.ts.
    { source: "/portal/:path*", headers: [sameOrigin] },
    {
      source: "/api/portal/:path*",
      headers: [{ key: "Content-Security-Policy", value: portalContentSecurityPolicy({ ...options, nonce: undefined }) }, sameOrigin],
    },
  ];
}
