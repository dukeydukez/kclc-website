import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Proxy-level checks for Task 15a: no shared cache may keep a redirect, a
// denial or anything that sets a cookie, and two-step redirects carry `next`.

type CookieSet = { name: string; value: string; options: Record<string, unknown> };

let claims: { claims: { sub: string } } | null = null;
let access: Record<string, unknown> | null = null;
let aal = { currentLevel: "aal1", nextLevel: "aal1" };
let refresh: { cookies: CookieSet[]; headers: Record<string, string> } | null = null;

const calls: string[] = [];
let viewStateError: { code: string } | null = null;
const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
  calls.push(args ? `${name}:${String(args.p_reason)}` : name);
  if (name === "my_view_state") return { data: access ? [access] : [], error: viewStateError };
  if (name === "end_view_as") return { data: true, error: null };
  return { data: null, error: { code: "PGRST202" } };
});
const signOut = vi.fn(async () => {
  calls.push("signOut");
  return { error: null };
});

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    opts: { cookies: { setAll: (c: CookieSet[], h: Record<string, string>) => void } },
  ) => ({
    auth: {
      getClaims: async () => {
        if (refresh) opts.cookies.setAll(refresh.cookies, refresh.headers);
        return claims ? { data: claims, error: null } : { data: null, error: { name: "AuthSessionMissingError" } };
      },
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: aal, error: null }) },
      signOut,
    },
    schema: () => ({ rpc }),
  }),
}));

const { proxy, detailsAnsweredFrom, sensitiveMemberFrom } = await import("./proxy");
const { resetPortalNoticesForTests } = await import("@/lib/portal/log");

const NO_STORE = "private, no-store";
const request = (
  path: string,
  cookies: Record<string, string> = {},
  init: { method?: string; headers?: Record<string, string> } = {},
) => {
  const req = new NextRequest(new URL(path, "https://kclcministries.org"), init);
  for (const [name, value] of Object.entries(cookies)) req.cookies.set(name, value);
  return req;
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  claims = null;
  access = null;
  aal = { currentLevel: "aal1", nextLevel: "aal1" };
  refresh = null;
  viewStateError = null;
  calls.length = 0;
  rpc.mockClear();
  signOut.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const signedIn = (role = "staff", mfaFrom: string | null = null) => {
  claims = { claims: { sub: "u1" } };
  access = {
    status: "approved",
    church_role: role,
    mfa_required_from: mfaFrom,
    details_answered_at: "2026-12-20T00:00:00Z",
  };
};

describe("proxy Cache-Control", () => {
  it("marks the signed-out redirect to sign-in private, no-store", async () => {
    const res = await proxy(request("/portal/files"));
    expect(res.status).toBe(307);
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("marks an API denial private, no-store", async () => {
    const res = await proxy(request("/api/portal/files"));
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("passes the digest schedule route through untouched, with no session and no Supabase config", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const res = await proxy(request("/api/portal/digest"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("passes the storage sweep route through untouched, with no session and no Supabase config", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const res = await proxy(request("/api/portal/storage-sweep"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("passes the push drain route through untouched, with no session and no Supabase config", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const res = await proxy(request("/api/portal/push/drain"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("passes the security alert drain route through untouched, with no session and no Supabase config", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const res = await proxy(request("/api/portal/security-alerts/drain"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("does not pass other push paths through", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const res = await proxy(request("/api/portal/push/other"));
    expect(res.headers.get("x-middleware-next")).not.toBe("1");
  });

  it("marks a two-step redirect private, no-store", async () => {
    signedIn("leadership", "2026-01-01");
    const res = await proxy(request("/portal/calendar"));
    expect(res.status).toBe(307);
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("marks an allowed response private, no-store when it sets a cookie", async () => {
    signedIn();
    const res = await proxy(request("/portal/calendar"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.cookies.get("portal_seen")).toBeDefined();
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("marks an allowed response private, no-store when Supabase refreshed the session", async () => {
    refresh = { cookies: [{ name: "sb-x-auth-token", value: "v", options: {} }], headers: { "Cache-Control": "no-cache" } };
    signedIn();
    const res = await proxy(request("/portal"));
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("leaves a signed-out public page that sets no cookie alone", async () => {
    const res = await proxy(request("/portal/sign-in"));
    expect(res.cookies.getAll()).toEqual([]);
    expect(res.headers.get("cache-control")).toBeNull();
  });

  it("marks a signed-out public page that clears a stale cookie private, no-store", async () => {
    const res = await proxy(request("/portal/sign-in", { portal_seen: "123" }));
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });
});

describe("sensitive pages are never cached", () => {
  it("guard: a signed-in allowed response for a file folder is private, no-store", async () => {
    signedIn();
    const res = await proxy(request("/portal/files/3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("guard: a signed-in allowed response for the access record is private, no-store", async () => {
    signedIn("super_admin", "2026-01-01");
    aal = { currentLevel: "aal2", nextLevel: "aal2" };
    const res = await proxy(request("/portal/admin/sensitive-access"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });
});

describe("proxy two-step redirects carry next", () => {
  it("sends a leader due for setup to setup with the page they asked for", async () => {
    signedIn("leadership", "2026-01-01");
    const res = await proxy(request("/portal/files/abc?sort=new"));
    const to = new URL(res.headers.get("location") ?? "");
    expect(to.pathname).toBe("/portal/security/setup");
    expect(to.searchParams.get("next")).toBe("/portal/files/abc?sort=new");
  });

  it("sends a leader with a factor to verify with next", async () => {
    signedIn("admin", "2026-01-01");
    aal = { currentLevel: "aal1", nextLevel: "aal2" };
    const res = await proxy(request("/portal/admin"));
    const to = new URL(res.headers.get("location") ?? "");
    expect(to.pathname).toBe("/portal/security/verify");
    expect(to.searchParams.get("next")).toBe("/portal/admin");
  });
});

describe("proxy NODE_ENV", () => {
  it("passes NODE_ENV through, so the fixture preview opens only under next dev", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const dev = await proxy(request("/portal/preview"));
    expect(dev.status).toBe(200);
    expect(dev.headers.get("location")).toBeNull();

    vi.stubEnv("NODE_ENV", "production");
    const prod = await proxy(request("/portal/preview"));
    expect(prod.status).toBe(307);
    expect(prod.headers.get("location")).toContain("/portal/sign-in");
  });
});

describe("proxy Content-Security-Policy nonce", () => {
  const nonceOf = (csp: string | null) => csp?.match(/'nonce-([^']+)'/)?.[1];

  it("gives a portal page a CSP with a fresh nonce and no inline scripts", async () => {
    signedIn();
    const res = await proxy(request("/portal/files"));
    const csp = res.headers.get("content-security-policy");
    const script = csp?.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
    expect(nonceOf(csp)).toMatch(/^[A-Za-z0-9+/=]{20,}$/);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
  });

  it("hands Next the same nonce on the request, so its bootstrap scripts carry it", async () => {
    signedIn();
    const res = await proxy(request("/portal/files"));
    const forwarded = res.headers.get("x-middleware-request-content-security-policy");
    expect(nonceOf(forwarded)).toBe(nonceOf(res.headers.get("content-security-policy")));
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(forwarded));
  });

  it("never reuses a nonce across requests", async () => {
    signedIn();
    const a = nonceOf((await proxy(request("/portal/files"))).headers.get("content-security-policy"));
    const b = nonceOf((await proxy(request("/portal/files"))).headers.get("content-security-policy"));
    expect(a).not.toBe(b);
  });

  it("keeps the CSP on the signed-out redirect to sign-in", async () => {
    const res = await proxy(request("/portal/files"));
    expect(res.status).toBe(307);
    expect(nonceOf(res.headers.get("content-security-policy"))).toBeDefined();
  });

  it("leaves portal API responses to the static, nonce-free policy", async () => {
    signedIn();
    const res = await proxy(request("/api/portal/files"));
    expect(res.headers.get("content-security-policy")).toBeNull();
  });
});

describe("proxy About you gate", () => {
  it("a row with details_answered_at null redirects to about-you", async () => {
    signedIn();
    access = { ...access, details_answered_at: null };
    const res = await proxy(request("/portal/calendar"));
    const to = new URL(res.headers.get("location") ?? "");
    expect(to.pathname).toBe("/portal/about-you");
    expect(to.searchParams.get("next")).toBe("/portal/calendar");
  });

  it("a row without the key allows /portal and logs a notice", async () => {
    resetPortalNoticesForTests();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    signedIn();
    access = { status: "approved", church_role: "staff", mfa_required_from: null };
    const res = await proxy(request("/portal"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(warn).toHaveBeenCalledWith("[portal] my_access has no details_answered_at; migration not applied");
  });

  it("logs the migration notice once per process, however many requests hit it", () => {
    resetPortalNoticesForTests();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(detailsAnsweredFrom({ status: "approved" })).toBe(true);
    expect(detailsAnsweredFrom({ status: "approved" })).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("detailsAnsweredFrom(undefined) and detailsAnsweredFrom(null) return false", () => {
    expect(detailsAnsweredFrom(undefined)).toBe(false);
    expect(detailsAnsweredFrom(null)).toBe(false);
  });
});

describe("sensitive ministry members in the proxy", () => {
  it("sends a staff member of a sensitive ministry at aal1 to two-step setup", async () => {
    signedIn();
    access = { ...access, sensitive_member: true };
    const res = await proxy(request("/portal/files"));
    expect(new URL(res.headers.get("location") ?? "").pathname).toBe("/portal/security/setup");
  });

  it("sensitive_member false lets staff through as today", async () => {
    signedIn();
    access = { ...access, sensitive_member: false };
    const res = await proxy(request("/portal/files"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("a row without the key counts as false and logs a notice once", () => {
    resetPortalNoticesForTests();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(sensitiveMemberFrom({ status: "approved" })).toBe(false);
    expect(sensitiveMemberFrom({ status: "approved" })).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("[portal] my_access has no sensitive_member; migration not applied");
    expect(sensitiveMemberFrom(null)).toBe(false);
    expect(sensitiveMemberFrom({ sensitive_member: true })).toBe(true);
  });
});

describe("proxy while a Super Admin views as someone", () => {
  const TARGET = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
  const READ_ONLY = { error: "read_only", reason: "view_as" };

  /** The real caller is an approved super admin at aal2, viewing as `target`. */
  const viewing = (target: Record<string, unknown> = {}) => {
    claims = { claims: { sub: "admin" } };
    aal = { currentLevel: "aal2", nextLevel: "aal2" };
    access = {
      status: "approved",
      church_role: "super_admin",
      mfa_required_from: "2026-01-01",
      details_answered_at: "2026-12-20T00:00:00Z",
      sensitive_member: false,
      viewing_as_id: TARGET,
      viewing_as_name: "Celine Robinson",
      viewing_as_role: "staff",
      viewing_as_ministries: ["Graphics", "Media"],
      viewing_as_mfa_enrolled: false,
      view_expires_at: "2027-01-06T15:30:00Z",
      view_lapsed: null,
      ...target,
    };
  };

  it("gates on the real caller, not the target", async () => {
    // The row's own columns are the real caller's; the target being pending lives only in my_access().
    viewing();
    const res = await proxy(request("/portal/files"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("never sends the admin to the target’s two-step setup", async () => {
    viewing({ viewing_as_role: "leadership", viewing_as_mfa_enrolled: false });
    const res = await proxy(request("/portal/calendar"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("location")).toBeNull();
  });

  it("a suspended target never signs the admin out", async () => {
    viewing();
    const res = await proxy(request("/portal"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(signOut).not.toHaveBeenCalled();
    expect(calls).not.toContain("end_view_as:idle");
  });

  it("refuses a POST from a page that never saw the banner", async () => {
    viewing();
    const res = await proxy(
      request("/portal/files", {}, { method: "POST", headers: { "Next-Action": "abc123" } }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual(READ_ONLY);
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
    expect(res.cookies.get("portal_seen")).toBeDefined();
  });

  it("refuses an API write with the same body and keeps refreshed cookies", async () => {
    refresh = { cookies: [{ name: "sb-x-auth-token", value: "v", options: {} }], headers: { "Cache-Control": "no-cache" } };
    viewing();
    const res = await proxy(request("/api/portal/files", {}, { method: "DELETE" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual(READ_ONLY);
    expect(res.cookies.get("sb-x-auth-token")?.value).toBe("v");
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("allows POST to the exit route while viewing", async () => {
    viewing();
    const res = await proxy(request("/api/portal/view-as/exit", {}, { method: "POST" }));
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("sends About you to /portal while viewing", async () => {
    viewing();
    const res = await proxy(request("/portal/about-you"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location") ?? "").pathname).toBe("/portal");
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("guard: lets the same POST through when not viewing", async () => {
    signedIn();
    const res = await proxy(request("/portal/files", {}, { method: "POST", headers: { "Next-Action": "abc123" } }));
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("an expired view ends with reason expired and flags the request", async () => {
    signedIn("super_admin", "2026-01-01");
    aal = { currentLevel: "aal2", nextLevel: "aal2" };
    access = { ...access, view_lapsed: "expired" };
    const res = await proxy(request("/portal/files"));
    expect(calls).toContain("end_view_as:expired");
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("x-middleware-request-x-portal-view-ended")).toBe("expired");
    expect(res.cookies.get("portal_seen")).toBeDefined();
  });

  it("an expired view keeps the nonce and refreshed cookies on the rebuilt response", async () => {
    refresh = { cookies: [{ name: "sb-x-auth-token", value: "v", options: {} }], headers: { "Cache-Control": "no-cache" } };
    signedIn("super_admin", "2026-01-01");
    aal = { currentLevel: "aal2", nextLevel: "aal2" };
    access = { ...access, view_lapsed: "expired" };
    const res = await proxy(request("/portal/files"));
    expect(res.cookies.get("sb-x-auth-token")?.value).toBe("v");
    expect(res.headers.get("x-middleware-request-x-nonce")).toBeTruthy();
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("demotion lapse ends with reason access and no notice header", async () => {
    signedIn("admin", "2026-01-01");
    aal = { currentLevel: "aal2", nextLevel: "aal2" };
    access = { ...access, view_lapsed: "access" };
    const res = await proxy(request("/portal/files"));
    expect(calls).toContain("end_view_as:access");
    expect(res.headers.get("x-middleware-request-x-portal-view-ended")).toBeNull();
  });

  it("never trusts a notice header the browser sent", async () => {
    signedIn();
    const res = await proxy(request("/portal/files", {}, { headers: { "x-portal-view-ended": "expired" } }));
    expect(res.headers.get("x-middleware-request-x-portal-view-ended")).toBeNull();
    expect(res.headers.get("x-middleware-override-headers")).not.toContain("x-portal-view-ended");
  });

  it("idle sign-out while viewing ends view-as first", async () => {
    viewing();
    const res = await proxy(request("/portal/files", { portal_seen: String(Date.now() - 13 * 60 * 60 * 1000) }));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location") ?? "").searchParams.get("idle")).toBe("1");
    expect(calls.indexOf("end_view_as:idle")).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf("end_view_as:idle")).toBeLessThan(calls.indexOf("signOut"));
  });

  it("does not call my_access", async () => {
    viewing();
    await proxy(request("/portal/files"));
    signedIn();
    await proxy(request("/portal/files"));
    const names = rpc.mock.calls.map(([name]) => name);
    expect(names).toContain("my_view_state");
    expect(names).not.toContain("my_access");
  });

  it("fails closed when my_view_state errors", async () => {
    viewing();
    viewStateError = { code: "XX000" };
    const res = await proxy(request("/portal/files"));
    expect(new URL(res.headers.get("location") ?? "").searchParams.get("error")).toBe("1");
  });

  it("refuses a write to a public page when my_view_state errors", async () => {
    viewing();
    viewStateError = { code: "XX000" };
    const res = await proxy(
      request("/portal/sign-in", {}, { method: "POST", headers: { "Next-Action": "abc123" } }),
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable", reason: "access_error" });
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
    const read = await proxy(request("/portal/sign-in"));
    expect(read.headers.get("x-middleware-next")).toBe("1");
  });

  it("refuses a write to a public page on a broken view row", async () => {
    viewing({ viewing_as_role: "pope" });
    const res = await proxy(request("/portal/reset", {}, { method: "POST" }));
    expect(res.status).toBe(503);
  });

  it("guard: a signed-out visitor can still POST to sign-in", async () => {
    viewStateError = { code: "XX000" };
    const res = await proxy(
      request("/portal/sign-in", {}, { method: "POST", headers: { "Next-Action": "abc123" } }),
    );
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("fails closed on a broken view row, never falling back to the admin’s own view", async () => {
    viewing({ viewing_as_role: "pope" });
    const page = await proxy(request("/portal/files"));
    expect(new URL(page.headers.get("location") ?? "").searchParams.get("error")).toBe("1");
    const api = await proxy(request("/api/portal/files"));
    expect(api.status).toBe(503);
  });
});
