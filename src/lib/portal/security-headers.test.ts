import { describe, expect, it } from "vitest";
import { portalContentSecurityPolicy, securityHeaderRules } from "./security-headers";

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

  it("lets the browser reach Supabase and Turnstile, and nothing else", () => {
    const csp = directives(portalContentSecurityPolicy({ supabaseUrl: `${SUPABASE}/`, dev: false }));
    // Realtime ("Online now") is a WebSocket to the same host: the https origin alone doesn't allow wss.
    expect(csp.get("connect-src")).toEqual(["'self'", SUPABASE, "wss://abcd.supabase.co"]);
    expect(csp.get("script-src")).toEqual(["'self'", "'unsafe-inline'", "https://challenges.cloudflare.com"]);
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

describe("securityHeaderRules", () => {
  const rules = securityHeaderRules({ supabaseUrl: SUPABASE, dev: false });
  const headersFor = (source: string) => rules.find((r) => r.source === source)?.headers ?? [];
  const value = (source: string, key: string) => headersFor(source).find((h) => h.key === key)?.value;

  it("gives every route SAMEORIGIN framing and nothing more", () => {
    expect(headersFor("/:path*")).toEqual([{ key: "X-Frame-Options", value: "SAMEORIGIN" }]);
  });

  it("gives the portal and its API the CSP, nosniff and same-origin referrers", () => {
    for (const source of ["/portal/:path*", "/api/portal/:path*"]) {
      expect(value(source, "Content-Security-Policy")).toContain("frame-ancestors 'none'");
      expect(value(source, "X-Content-Type-Options")).toBe("nosniff");
      expect(value(source, "Referrer-Policy")).toBe("same-origin");
    }
  });
});
