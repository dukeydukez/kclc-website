import { describe, expect, it } from "vitest";
import { portalContentSecurityPolicy, publicContentSecurityPolicy, securityHeaderRules } from "./security-headers";

const SUPABASE = "https://abcd.supabase.co";

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name, ...values] = d.split(/\s+/);
        return [name, values] as const;
      }),
  );
}

describe("portalContentSecurityPolicy", () => {
  it("locks framing, objects, base and forms to the portal's own origin", () => {
    const csp = directives(portalContentSecurityPolicy({ supabaseUrl: SUPABASE, dev: false }));
    expect(csp.get("default-src")).toEqual(["'self'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'self'"]);
    expect(csp.get("form-action")).toEqual(["'self'"]);
  });

  it("lets only its own origin start workers", () => {
    expect(directives(portalContentSecurityPolicy({ supabaseUrl: SUPABASE, dev: false })).get("worker-src")).toEqual(["'self'"]);
  });

  it("lets the browser reach Supabase and Turnstile, and nothing else", () => {
    const csp = directives(portalContentSecurityPolicy({ supabaseUrl: `${SUPABASE}/`, dev: false }));
    // Realtime ("Online now") is a WebSocket to the same host: the https origin alone doesn't allow wss.
    expect(csp.get("connect-src")).toEqual(["'self'", SUPABASE, "wss://abcd.supabase.co"]);
    // No nonce: an API response runs no scripts, so nothing inline is allowed.
    expect(csp.get("script-src")).toEqual(["'self'", "https://challenges.cloudflare.com"]);
    expect(csp.get("frame-src")).toEqual(["https://challenges.cloudflare.com"]);
    // Profile pictures load from one-hour signed Supabase Storage links.
    expect(csp.get("img-src")).toEqual(["'self'", "data:", "blob:", SUPABASE]);
    expect(csp.get("style-src")).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it("allows Realtime's wss on exactly the Supabase host, whatever path or port the URL carries", () => {
    expect(directives(portalContentSecurityPolicy({ supabaseUrl: `${SUPABASE}/rest/v1`, dev: false })).get("connect-src")).toEqual([
      "'self'",
      SUPABASE,
      "wss://abcd.supabase.co",
    ]);
    expect(
      directives(portalContentSecurityPolicy({ supabaseUrl: "https://abcd.supabase.co:8443/", dev: false })).get("connect-src"),
    ).toEqual(["'self'", "https://abcd.supabase.co:8443", "wss://abcd.supabase.co:8443"]);
  });

  it("adds 'unsafe-eval' only in development, where Next's dev runtime needs it", () => {
    expect(portalContentSecurityPolicy({ supabaseUrl: SUPABASE, dev: false })).not.toContain("unsafe-eval");
    expect(directives(portalContentSecurityPolicy({ supabaseUrl: SUPABASE, dev: true })).get("script-src")).toContain(
      "'unsafe-eval'",
    );
  });

  it("keeps img-src to 'self', data: and blob: when the Supabase URL is missing", () => {
    expect(directives(portalContentSecurityPolicy({ supabaseUrl: undefined, dev: false })).get("img-src")).toEqual([
      "'self'",
      "data:",
      "blob:",
    ]);
  });

  it("keeps connect-src to 'self' when the Supabase URL is missing or not https", () => {
    expect(directives(portalContentSecurityPolicy({ supabaseUrl: undefined, dev: false })).get("connect-src")).toEqual([
      "'self'",
    ]);
    expect(
      directives(portalContentSecurityPolicy({ supabaseUrl: "javascript:alert(1)", dev: false })).get("connect-src"),
    ).toEqual(["'self'"]);
  });
});

describe("portalContentSecurityPolicy with a nonce", () => {
  const NONCE = "bm9uY2UtdmFsdWU=";

  it("allows only scripts carrying this request's nonce, and what they load", () => {
    const script = directives(portalContentSecurityPolicy({ supabaseUrl: SUPABASE, dev: false, nonce: NONCE })).get("script-src");
    expect(script).toEqual(["'self'", `'nonce-${NONCE}'`, "'strict-dynamic'", "https://challenges.cloudflare.com"]);
    expect(script).not.toContain("'unsafe-inline'");
  });

  it("keeps 'unsafe-eval' for development only", () => {
    const dev = directives(portalContentSecurityPolicy({ supabaseUrl: SUPABASE, dev: true, nonce: NONCE })).get("script-src");
    expect(dev).toContain("'unsafe-eval'");
  });
});

describe("publicContentSecurityPolicy", () => {
  const csp = directives(publicContentSecurityPolicy({ dev: false }));

  it("locks objects, base and framing, and upgrades insecure requests", () => {
    expect(csp.get("default-src")).toEqual(["'self'"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'self'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'self'"]);
    expect(csp.has("upgrade-insecure-requests")).toBe(true);
  });

  it("lets in exactly the services the public site embeds", () => {
    expect(csp.get("script-src")).toEqual([
      "'self'",
      "'unsafe-inline'",
      "https://js.churchcenter.com",
      "https://challenges.cloudflare.com",
    ]);
    expect(csp.get("frame-src")).toEqual([
      "https://www.youtube.com",
      "https://www.youtube-nocookie.com",
      "https://www.google.com",
      "https://challenges.cloudflare.com",
      "https://*.churchcenter.com",
    ]);
    // Announcement uploads go browser to Vercel Blob.
    expect(csp.get("connect-src")).toEqual(expect.arrayContaining(["'self'", "https://vercel.com", "https://*.public.blob.vercel-storage.com"]));
    expect(csp.get("img-src")).toEqual(expect.arrayContaining(["'self'", "data:", "https://i.ytimg.com"]));
  });

  it("never allows eval outside development", () => {
    expect(publicContentSecurityPolicy({ dev: false })).not.toContain("unsafe-eval");
    expect(directives(publicContentSecurityPolicy({ dev: true })).get("script-src")).toContain("'unsafe-eval'");
  });
});

describe("securityHeaderRules", () => {
  const rules = securityHeaderRules({ supabaseUrl: SUPABASE, dev: false });
  const headersFor = (source: string) => rules.find((r) => r.source === source)?.headers ?? [];
  const value = (source: string, key: string) => headersFor(source).find((h) => h.key === key)?.value;
  const PUBLIC = rules.find((r) => r.source.startsWith("/:path("))?.source ?? "missing";

  it("gives every route framing, nosniff and a permissions lockdown", () => {
    expect(value("/:path*", "X-Frame-Options")).toBe("SAMEORIGIN");
    expect(value("/:path*", "X-Content-Type-Options")).toBe("nosniff");
    expect(value("/:path*", "Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=(), browsing-topics=()");
  });

  it("gives public pages the public CSP and referrers YouTube embeds accept", () => {
    expect(value(PUBLIC, "Content-Security-Policy")).toBe(publicContentSecurityPolicy({ dev: false }));
    expect(value(PUBLIC, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("matches public paths but never the portal or its API", () => {
    const pattern = new RegExp(`^${PUBLIC.replace("/:path", "/")}$`);
    for (const path of ["/", "/about", "/visit", "/signature", "/api/contact", "/portal-preview/a.png", "/portal-sweater"]) {
      expect(pattern.test(path), path).toBe(true);
    }
    for (const path of ["/portal", "/portal/sign-in", "/api/portal", "/api/portal/files", "/portal-sw.js"]) {
      expect(pattern.test(path), path).toBe(false);
    }
  });

  it("serves the worker with its own type, no-store caching and a script-only CSP", () => {
    expect(value("/portal-sw.js", "Content-Type")).toBe("application/javascript; charset=utf-8");
    expect(value("/portal-sw.js", "Cache-Control")).toBe("no-cache, no-store, must-revalidate");
    expect(value("/portal-sw.js", "Content-Security-Policy")).toBe("default-src 'self'; script-src 'self'");
    expect(value("/portal-sw.js", "Referrer-Policy")).toBe("same-origin");
  });

  it("leaves the portal pages' CSP to the proxy, which adds a fresh nonce", () => {
    expect(value("/portal/:path*", "Content-Security-Policy")).toBeUndefined();
    expect(value("/portal/:path*", "Referrer-Policy")).toBe("same-origin");
  });

  it("gives the portal API a nonce-free CSP and same-origin referrers", () => {
    expect(value("/api/portal/:path*", "Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(directives(value("/api/portal/:path*", "Content-Security-Policy") ?? "").get("script-src")).not.toContain("'unsafe-inline'");
    expect(value("/api/portal/:path*", "Referrer-Policy")).toBe("same-origin");
  });
});
