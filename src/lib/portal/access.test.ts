import { describe, expect, it } from "vitest";
import {
  type AccessInput,
  ABOUT_YOU,
  IDLE_LIMIT_MS,
  PORTAL_MODE_COOKIE,
  PORTAL_SEEN_COOKIE,
  PUBLIC_PORTAL_PATHS,
  apiDenial,
  decidePortalAccess,
  isCalendarFeedPath,
  isDigestRoutePath,
  isStorageSweepRoutePath,
  isPushDrainRoutePath,
  isSecurityAlertsDrainRoutePath,
  SECURITY_ALERTS_DRAIN_ROUTE,
  PUSH_DRAIN_ROUTE,
  isWordDraftRoutePath,
  parseLastActivity,
  parseSessionMode,
  safePortalNext,
  torontoDate,
  VIEW_AS_EXIT_ROUTE,
  viewAsGate,
} from "./access";

const NOW = Date.parse("2027-03-01T15:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const signedOut = (path: string, extra: Partial<AccessInput> = {}): AccessInput => ({
  path,
  signedIn: false,
  today: "2027-03-01",
  nowMs: NOW,
  ...extra,
});

const staff = (path: string, extra: Partial<AccessInput> = {}): AccessInput => ({
  path,
  signedIn: true,
  status: "approved",
  churchRole: "staff",
  mfaRequiredFrom: null,
  detailsAnswered: true,
  today: "2027-03-01",
  aal: { current: "aal1", next: "aal1" },
  sessionMode: "shared",
  lastActivityMs: NOW - HOUR,
  nowMs: NOW,
  ...extra,
});

const leader = (extra: Partial<AccessInput> = {}): AccessInput =>
  staff("/portal/calendar", {
    churchRole: "leadership",
    mfaRequiredFrom: "2027-01-15",
    ...extra,
  });

describe("constants", () => {
  it("exposes the public portal paths and cookie names", () => {
    expect(PUBLIC_PORTAL_PATHS).toEqual([
      "/portal/sign-in",
      "/portal/sign-up",
      "/portal/forgot",
      "/portal/reset",
      "/portal/auth",
    ]);
    expect(PORTAL_MODE_COOKIE).toBe("portal_mode");
    expect(PORTAL_SEEN_COOKIE).toBe("portal_seen");
    expect(IDLE_LIMIT_MS).toEqual({ shared: 12 * HOUR, trusted: 30 * DAY });
  });
});

describe("decidePortalAccess: brief table", () => {
  const cases: Array<[string, AccessInput, ReturnType<typeof decidePortalAccess>["kind"], string?]> = [
    [
      "signed out on /portal/calendar goes to sign-in with next",
      signedOut("/portal/calendar"),
      "redirect",
      "/portal/sign-in?next=%2Fportal%2Fcalendar",
    ],
    ["signed out on /portal/sign-up is allowed", signedOut("/portal/sign-up"), "allow"],
    ["pending goes to /portal/pending", staff("/portal", { status: "pending" }), "redirect", "/portal/pending"],
    [
      "declined signs out as blocked",
      staff("/portal", { status: "declined" }),
      "signout",
      "/portal/sign-in?blocked=1",
    ],
    [
      "suspended signs out as blocked",
      staff("/portal", { status: "suspended" }),
      "signout",
      "/portal/sign-in?blocked=1",
    ],
    [
      "leadership with MFA due and no factor goes to setup",
      leader({ aal: { current: "aal1", next: "aal1" } }),
      "redirect",
      "/portal/security/setup?next=%2Fportal%2Fcalendar",
    ],
    [
      "leadership at aal1 with a factor goes to verify",
      leader({ aal: { current: "aal1", next: "aal2" } }),
      "redirect",
      "/portal/security/verify?next=%2Fportal%2Fcalendar",
    ],
    [
      "leadership whose MFA date is in the future is allowed",
      leader({ mfaRequiredFrom: "2027-03-02", aal: { current: "aal1", next: "aal1" } }),
      "allow",
    ],
    [
      "shared mode idle 12h + 1s signs out",
      staff("/portal", { sessionMode: "shared", lastActivityMs: NOW - 12 * HOUR - 1000 }),
      "signout",
      "/portal/sign-in?idle=1",
    ],
    [
      "trusted mode at 29 days is allowed",
      staff("/portal", { sessionMode: "trusted", lastActivityMs: NOW - 29 * DAY }),
      "allow",
    ],
    [
      "trusted mode at 30 days + 1s signs out",
      staff("/portal", { sessionMode: "trusted", lastActivityMs: NOW - 30 * DAY - 1000 }),
      "signout",
      "/portal/sign-in?idle=1",
    ],
    ["an approved staff member is allowed", staff("/portal/calendar"), "allow"],
  ];

  it.each(cases)("%s", (_name, input, kind, to) => {
    const decision = decidePortalAccess(input);
    expect(decision.kind).toBe(kind);
    if (to !== undefined) expect(decision).toMatchObject({ to });
  });
});

describe("decidePortalAccess: MFA", () => {
  it("leadership at aal2 is allowed", () => {
    expect(decidePortalAccess(leader({ aal: { current: "aal2", next: "aal2" } })).kind).toBe("allow");
  });

  it("admin is held to the same MFA rule", () => {
    expect(
      decidePortalAccess(leader({ churchRole: "admin", aal: { current: "aal1", next: "aal2" } })),
    ).toMatchObject({ kind: "redirect", to: "/portal/security/verify?next=%2Fportal%2Fcalendar" });
  });

  it("MFA applies on the required date itself (Toronto today)", () => {
    expect(
      decidePortalAccess(leader({ mfaRequiredFrom: "2027-03-01", aal: { current: "aal1", next: "aal1" } })),
    ).toMatchObject({ kind: "redirect", to: "/portal/security/setup?next=%2Fportal%2Fcalendar" });
  });

  it("leadership with no MFA date is treated as due now (mirrors portal.mfa_satisfied)", () => {
    expect(
      decidePortalAccess(leader({ mfaRequiredFrom: null, aal: { current: "aal1", next: "aal1" } })),
    ).toMatchObject({ kind: "redirect", to: "/portal/security/setup?next=%2Fportal%2Fcalendar" });
    expect(decidePortalAccess(leader({ mfaRequiredFrom: null, aal: { current: "aal2", next: "aal2" } })).kind).toBe(
      "allow",
    );
  });

  it("staff are never forced into MFA, whatever the date", () => {
    expect(decidePortalAccess(staff("/portal", { mfaRequiredFrom: "2026-01-01" })).kind).toBe("allow");
  });

  it("missing AAL data fails closed to setup", () => {
    expect(decidePortalAccess(leader({ aal: undefined }))).toMatchObject({
      kind: "redirect",
      to: "/portal/security/setup?next=%2Fportal%2Fcalendar",
    });
  });

  it("carries the page and its query through to after two-step", () => {
    const verify = leader({ path: "/portal/files/abc", search: "?sort=new", aal: { current: "aal1", next: "aal2" } });
    expect(decidePortalAccess(verify)).toMatchObject({
      kind: "redirect",
      to: `/portal/security/verify?next=${encodeURIComponent("/portal/files/abc?sort=new")}`,
    });
    expect(decidePortalAccess({ ...verify, aal: { current: "aal1", next: "aal1" } })).toMatchObject({
      to: `/portal/security/setup?next=${encodeURIComponent("/portal/files/abc?sort=new")}`,
    });
  });

  it("passes next through safePortalNext, so an odd path falls back to /portal", () => {
    expect(decidePortalAccess(leader({ path: "/portal//evil.example" }))).toMatchObject({
      to: "/portal/security/setup?next=%2Fportal",
    });
  });
});

describe("decidePortalAccess: no redirect loops", () => {
  it("pending users can reach /portal/pending", () => {
    expect(decidePortalAccess(staff("/portal/pending", { status: "pending" })).kind).toBe("allow");
  });

  it("a signed-in user with no profile row is treated as pending", () => {
    expect(decidePortalAccess(staff("/portal/files", { status: undefined }))).toMatchObject({
      kind: "redirect",
      to: "/portal/pending",
    });
    expect(decidePortalAccess(staff("/portal/pending", { status: undefined })).kind).toBe("allow");
  });

  it("approved users are moved off /portal/pending", () => {
    expect(decidePortalAccess(staff("/portal/pending"))).toMatchObject({ kind: "redirect", to: "/portal" });
  });

  it("users who need setup can reach the setup page", () => {
    expect(decidePortalAccess(leader({ path: "/portal/security/setup" })).kind).toBe("allow");
  });

  it("users who need to verify can reach the verify page", () => {
    expect(
      decidePortalAccess(leader({ path: "/portal/security/verify", aal: { current: "aal1", next: "aal2" } })).kind,
    ).toBe("allow");
  });

  it("approved staff can reach the security pages to opt in to two-factor", () => {
    expect(decidePortalAccess(staff("/portal/security/setup")).kind).toBe("allow");
  });

  it("pending users can't reach the security pages", () => {
    expect(decidePortalAccess(staff("/portal/security/setup", { status: "pending" }))).toMatchObject({
      kind: "redirect",
      to: "/portal/pending",
    });
  });

  it.each(PUBLIC_PORTAL_PATHS)("signed out on %s is allowed", (path) => {
    expect(decidePortalAccess(signedOut(path)).kind).toBe("allow");
  });

  it("signed out on a nested public path is allowed", () => {
    expect(decidePortalAccess(signedOut("/portal/auth/callback")).kind).toBe("allow");
  });

  it("a lookalike of a public path is not public", () => {
    expect(decidePortalAccess(signedOut("/portal/sign-inx")).kind).toBe("redirect");
  });

  it("signed out on /portal/pending goes to sign-in", () => {
    expect(decidePortalAccess(signedOut("/portal/pending"))).toMatchObject({
      kind: "redirect",
      to: "/portal/sign-in?next=%2Fportal%2Fpending",
    });
  });

  it("a signed-in approved user on sign-in or sign-up is sent to /portal", () => {
    expect(decidePortalAccess(staff("/portal/sign-in"))).toMatchObject({ kind: "redirect", to: "/portal" });
    expect(decidePortalAccess(staff("/portal/sign-up"))).toMatchObject({ kind: "redirect", to: "/portal" });
  });

  it("a signed-in user can still use the auth callback and password reset pages", () => {
    expect(decidePortalAccess(staff("/portal/auth/callback")).kind).toBe("allow");
    expect(decidePortalAccess(staff("/portal/reset")).kind).toBe("allow");
    expect(decidePortalAccess(staff("/portal/reset", { status: "pending" })).kind).toBe("allow");
  });

  it("a blocked user on sign-in is still signed out (once signed out, sign-in is allowed)", () => {
    expect(decidePortalAccess(staff("/portal/sign-in", { status: "suspended" }))).toMatchObject({
      kind: "signout",
      to: "/portal/sign-in?blocked=1",
    });
    expect(decidePortalAccess(signedOut("/portal/sign-in")).kind).toBe("allow");
  });
});

describe("decidePortalAccess: access lookup errors fail closed", () => {
  it("redirects to sign-in?error=1 without signing out", () => {
    expect(decidePortalAccess(staff("/portal/files", { accessError: true }))).toEqual({
      kind: "redirect",
      to: "/portal/sign-in?error=1",
      reason: "access_error",
    });
  });

  it("never allows a protected page on error, even with an approved status in hand", () => {
    expect(decidePortalAccess(staff("/portal", { accessError: true })).kind).not.toBe("allow");
  });

  it("lets the sign-in page render so the error doesn't loop", () => {
    expect(decidePortalAccess(staff("/portal/sign-in", { accessError: true })).kind).toBe("allow");
  });
});

describe("decidePortalAccess: idle edges", () => {
  it("exactly 12h in shared mode is still allowed", () => {
    expect(decidePortalAccess(staff("/portal", { lastActivityMs: NOW - 12 * HOUR })).kind).toBe("allow");
  });

  it("absent mode is treated as shared", () => {
    expect(
      decidePortalAccess(staff("/portal", { sessionMode: undefined, lastActivityMs: NOW - 13 * HOUR })).kind,
    ).toBe("signout");
  });

  it("absent last activity is treated as now", () => {
    expect(decidePortalAccess(staff("/portal", { lastActivityMs: undefined })).kind).toBe("allow");
  });

  it("idle sign-out wins over everything else, even on public pages", () => {
    expect(
      decidePortalAccess(staff("/portal/reset", { lastActivityMs: NOW - 13 * HOUR, accessError: true })),
    ).toMatchObject({ kind: "signout", to: "/portal/sign-in?idle=1" });
  });
});

describe("decidePortalAccess: email links bypass the idle rule", () => {
  const stale = { lastActivityMs: NOW - 13 * HOUR };
  const cases: Array<[string, AccessInput, ReturnType<typeof decidePortalAccess>["kind"]]> = [
    ["a stale session can use the auth confirm link", staff("/portal/auth/confirm", stale), "allow"],
    ["the bypass covers /portal/auth itself", staff("/portal/auth", stale), "allow"],
    ["a lookalike of /portal/auth still idles out", staff("/portal/authority", stale), "signout"],
    ["other public pages still idle out", staff("/portal/reset", stale), "signout"],
    ["protected pages still idle out", staff("/portal/calendar", stale), "signout"],
    [
      "a blocked user on the auth link is still signed out",
      staff("/portal/auth/confirm", { ...stale, status: "suspended" }),
      "signout",
    ],
    [
      "an access error on the auth link still fails closed to the page itself",
      staff("/portal/auth/confirm", { ...stale, accessError: true }),
      "allow",
    ],
  ];
  it.each(cases)("%s", (_label, input, kind) => {
    expect(decidePortalAccess(input).kind).toBe(kind);
  });

  it("a blocked user is signed out as blocked, not idle", () => {
    expect(
      decidePortalAccess(staff("/portal/auth/confirm", { ...stale, status: "declined" })),
    ).toMatchObject({ to: "/portal/sign-in?blocked=1" });
  });
});

describe("decidePortalAccess: next parameter", () => {
  it("keeps the query string", () => {
    expect(decidePortalAccess(signedOut("/portal/files", { search: "?folder=abc" }))).toMatchObject({
      to: "/portal/sign-in?next=%2Fportal%2Ffiles%3Ffolder%3Dabc",
    });
  });

  it("can't be turned into an off-site redirect by a protocol-relative path", () => {
    const d = decidePortalAccess(signedOut("//evil.com/portal"));
    expect(d).toMatchObject({ kind: "redirect", to: "/portal/sign-in?next=%2Fportal" });
  });

  it("can't be turned into an off-site redirect by an encoded absolute URL", () => {
    const d = decidePortalAccess(signedOut("/https%3A%2F%2Fevil.com"));
    expect(d).toMatchObject({ kind: "redirect", to: "/portal/sign-in?next=%2Fportal" });
  });

  it("every redirect target is same-origin under /portal", () => {
    const inputs = [
      signedOut("//evil.com"),
      signedOut("/portal/x", { search: "?next=https://evil.com" }),
      staff("/portal", { status: "pending" }),
      staff("/portal", { status: "declined" }),
      leader(),
    ];
    for (const input of inputs) {
      const d = decidePortalAccess(input);
      if (d.kind === "allow") continue;
      const url = new URL(d.to, "https://kclc.example");
      expect(url.origin).toBe("https://kclc.example");
      expect(url.pathname.startsWith("/portal")).toBe(true);
    }
  });
});

describe("safePortalNext", () => {
  it.each([
    ["/portal", "/portal"],
    ["/portal/files?x=1", "/portal/files?x=1"],
    ["/portal#top", "/portal#top"],
  ])("keeps %s", (input, expected) => {
    expect(safePortalNext(input)).toBe(expected);
  });

  it.each([
    "//evil.com",
    "https://evil.com/portal",
    "/portalx",
    "/portal\\..\\evil",
    "/portal//evil.com",
    "/\\evil.com",
    "",
    undefined,
    null,
    "/api/portal/thing",
  ])("rejects %s", (input) => {
    expect(safePortalNext(input)).toBe("/portal");
  });
});

describe("API paths", () => {
  it("recognizes calendar feed routes", () => {
    expect(isCalendarFeedPath("/api/portal/calendar/abc123.ics")).toBe(true);
    expect(isCalendarFeedPath("/api/portal/calendarx")).toBe(false);
    expect(isCalendarFeedPath("/api/portal/files")).toBe(false);
  });

  it("calendar feed routes are allowed signed out (token auth handles them)", () => {
    expect(decidePortalAccess(signedOut("/api/portal/calendar/abc.ics")).kind).toBe("allow");
  });

  it("recognizes only the digest schedule route", () => {
    expect(isDigestRoutePath("/api/portal/digest")).toBe(true);
    expect(isDigestRoutePath("/api/portal/digestx")).toBe(false);
    expect(isDigestRoutePath("/api/portal/digest/extra")).toBe(false);
    expect(isDigestRoutePath("/api/portal/other")).toBe(false);
  });

  it("recognizes only the storage sweep route", () => {
    expect(isStorageSweepRoutePath("/api/portal/storage-sweep")).toBe(true);
    expect(isStorageSweepRoutePath("/api/portal/storage-sweepx")).toBe(false);
    expect(isStorageSweepRoutePath("/api/portal/storage-sweep/extra")).toBe(false);
    expect(decidePortalAccess(signedOut("/api/portal/storage-sweep")).kind).toBe("allow");
  });

  it("recognizes only the push drain route", () => {
    expect(PUSH_DRAIN_ROUTE).toBe("/api/portal/push/drain");
    expect(isPushDrainRoutePath("/api/portal/push/drain")).toBe(true);
    expect(isPushDrainRoutePath("/api/portal/push/drainx")).toBe(false);
    expect(isPushDrainRoutePath("/api/portal/push/drain/extra")).toBe(false);
    expect(isPushDrainRoutePath("/api/portal/push/other")).toBe(false);
    expect(decidePortalAccess(signedOut("/api/portal/push/drain")).kind).toBe("allow");
  });

  it("recognizes only the security alert drain route", () => {
    expect(SECURITY_ALERTS_DRAIN_ROUTE).toBe("/api/portal/security-alerts/drain");
    expect(isSecurityAlertsDrainRoutePath("/api/portal/security-alerts/drain")).toBe(true);
    expect(isSecurityAlertsDrainRoutePath("/api/portal/security-alerts/drainx")).toBe(false);
    expect(isSecurityAlertsDrainRoutePath("/api/portal/security-alerts/drain/extra")).toBe(false);
    expect(isSecurityAlertsDrainRoutePath("/api/portal/security-alerts")).toBe(false);
    expect(decidePortalAccess(signedOut("/api/portal/security-alerts/drain")).kind).toBe("allow");
    expect(decidePortalAccess(signedOut("/api/portal/security-alerts/other")).kind).toBe("redirect");
  });

  it("guard: /api/portal/push/other still needs a session", () => {
    expect(decidePortalAccess(signedOut("/api/portal/push/other")).kind).toBe("redirect");
    expect(decidePortalAccess(signedOut("/api/portal/push")).kind).toBe("redirect");
  });

  it("recognizes only the two word draft routes", () => {
    expect(isWordDraftRoutePath("/api/portal/word-drafts")).toBe(true);
    expect(isWordDraftRoutePath("/api/portal/word-drafts/remind")).toBe(true);
    expect(isWordDraftRoutePath("/api/portal/word-drafts/")).toBe(false);
    expect(isWordDraftRoutePath("/api/portal/word-drafts/x")).toBe(false);
    expect(isWordDraftRoutePath("/api/portal/word-drafts/remind/x")).toBe(false);
    expect(decidePortalAccess(signedOut("/api/portal/word-drafts")).kind).toBe("allow");
    expect(decidePortalAccess(signedOut("/api/portal/word-drafts/remind")).kind).toBe("allow");
    expect(decidePortalAccess(signedOut("/api/portal/word-drafts/x")).kind).toBe("redirect");
  });

  it("decidePortalAccess lets /api/portal/digest through with no session; /api/portal/other still needs one", () => {
    expect(decidePortalAccess(signedOut("/api/portal/digest")).kind).toBe("allow");
    expect(decidePortalAccess(signedOut("/api/portal/other")).kind).toBe("redirect");
  });

  it("other portal API routes get the same decision", () => {
    expect(decidePortalAccess(signedOut("/api/portal/files")).kind).toBe("redirect");
    expect(decidePortalAccess(staff("/api/portal/files", { status: "pending" })).kind).toBe("redirect");
    expect(decidePortalAccess(staff("/api/portal/files")).kind).toBe("allow");
  });

  it("maps decisions to JSON status codes", () => {
    expect(apiDenial(decidePortalAccess(signedOut("/api/portal/files")))).toEqual({
      status: 401,
      body: { error: "unauthenticated", reason: "signed_out" },
    });
    expect(apiDenial(decidePortalAccess(staff("/api/portal/files", { status: "suspended" })))).toEqual({
      status: 401,
      body: { error: "unauthenticated", reason: "blocked" },
    });
    expect(apiDenial(decidePortalAccess(staff("/api/portal/files", { status: "pending" })))).toEqual({
      status: 403,
      body: { error: "forbidden", reason: "pending" },
    });
    expect(apiDenial(decidePortalAccess(leader({ path: "/api/portal/files" })))).toEqual({
      status: 403,
      body: { error: "forbidden", reason: "mfa_setup" },
    });
    expect(apiDenial(decidePortalAccess(staff("/api/portal/files", { accessError: true })))).toEqual({
      status: 503,
      body: { error: "unavailable", reason: "access_error" },
    });
  });
});

describe("decidePortalAccess: an offboarded (suspended) person", () => {
  it.each(["/portal/forum", "/portal/plans", "/portal/admin"])("is signed out from %s", (path) => {
    expect(decidePortalAccess(staff(path, { status: "suspended" }))).toMatchObject({
      kind: "signout",
      reason: "blocked",
    });
  });

  it("is signed out even as a former admin at aal2", () => {
    const decision = decidePortalAccess(
      staff("/portal/admin", {
        status: "suspended",
        churchRole: "admin",
        mfaRequiredFrom: "2027-01-15",
        aal: { current: "aal2", next: "aal2" },
      }),
    );
    expect(decision).toMatchObject({ kind: "signout", reason: "blocked" });
  });

  it.each(["/api/portal/files", "/api/portal/forum", "/api/portal/plans"])("gets the API denial on %s", (path) => {
    expect(apiDenial(decidePortalAccess(staff(path, { status: "suspended" })))).toEqual({
      status: 401,
      body: { error: "unauthenticated", reason: "blocked" },
    });
  });
});

describe("cookie parsing", () => {
  it("mode defaults to shared", () => {
    expect(parseSessionMode(undefined)).toBe("shared");
    expect(parseSessionMode("weird")).toBe("shared");
    expect(parseSessionMode("trusted")).toBe("trusted");
    expect(parseSessionMode("shared")).toBe("shared");
  });

  it("last activity must be a positive integer epoch", () => {
    expect(parseLastActivity(undefined)).toBeUndefined();
    expect(parseLastActivity("abc")).toBeUndefined();
    expect(parseLastActivity("-5")).toBeUndefined();
    expect(parseLastActivity("1.5")).toBeUndefined();
    expect(parseLastActivity("1798815600000")).toBe(1798815600000);
  });
});

describe("torontoDate", () => {
  it("uses the America/Toronto calendar day, not UTC", () => {
    // 11:30 PM January 31, 2027 in Toronto is 04:30 UTC on February 1.
    expect(torontoDate(Date.parse("2027-02-01T04:30:00Z"))).toBe("2027-01-31");
    expect(torontoDate(Date.parse("2027-02-01T05:30:00Z"))).toBe("2027-02-01");
  });

  it("handles the spring-forward day", () => {
    expect(torontoDate(Date.parse("2027-03-14T23:00:00Z"))).toBe("2027-03-14");
  });
});

describe("decidePortalAccess: dev-only preview route", () => {
  it("lets a signed-out visitor reach /portal/preview in development", () => {
    expect(decidePortalAccess(signedOut("/portal/preview", { nodeEnv: "development" }))).toEqual({ kind: "allow" });
  });

  it("never exempts /portal/preview in production", () => {
    const d = decidePortalAccess(signedOut("/portal/preview", { nodeEnv: "production" }));
    expect(d.kind).toBe("redirect");
    expect(d.kind === "redirect" && d.to.startsWith("/portal/sign-in")).toBe(true);
  });

  it("fails closed when the environment is unknown or test", () => {
    expect(decidePortalAccess(signedOut("/portal/preview")).kind).toBe("redirect");
    expect(decidePortalAccess(signedOut("/portal/preview", { nodeEnv: "test" })).kind).toBe("redirect");
  });

  it("does not stretch the exemption to look-alike paths", () => {
    expect(decidePortalAccess(signedOut("/portal/previewer", { nodeEnv: "development" })).kind).toBe("redirect");
  });

  it("is not a public path, so production keeps it out of PUBLIC_PORTAL_PATHS", () => {
    expect(PUBLIC_PORTAL_PATHS).not.toContain("/portal/preview");
  });

  it("skips the access lookup error in development too", () => {
    const d = decidePortalAccess(staff("/portal/preview", { nodeEnv: "development", accessError: true }));
    expect(d).toEqual({ kind: "allow" });
  });
});

describe("decidePortalAccess: About you gate", () => {
  const ABOUT = "/portal/about-you";

  it("unanswered on /portal/calendar redirects to /portal/about-you?next=%2Fportal%2Fcalendar", () => {
    expect(ABOUT_YOU).toBe(ABOUT);
    expect(decidePortalAccess(staff("/portal/calendar", { detailsAnswered: false }))).toEqual({
      kind: "redirect",
      to: "/portal/about-you?next=%2Fportal%2Fcalendar",
      reason: "details_required",
    });
  });

  it("detailsAnswered undefined is not answered", () => {
    const d = decidePortalAccess(staff("/portal/calendar", { detailsAnswered: undefined }));
    expect(d).toMatchObject({ kind: "redirect", reason: "details_required" });
  });

  it("detailsAnswered false is not answered", () => {
    const d = decidePortalAccess(staff("/portal", { detailsAnswered: false }));
    expect(d).toMatchObject({ kind: "redirect", reason: "details_required" });
  });

  it("unanswered on /portal/about-you and /portal/security/setup is allowed", () => {
    expect(decidePortalAccess(staff(ABOUT, { detailsAnswered: false }))).toEqual({ kind: "allow" });
    expect(decidePortalAccess(staff("/portal/security/setup", { detailsAnswered: false }))).toEqual({ kind: "allow" });
  });

  it("guard: a lookalike path is gated, and a path under about-you is allowed, for an unanswered person", () => {
    for (const path of ["/portal/about-you-x", "/portal/about-youx"]) {
      expect(decidePortalAccess(staff(path, { detailsAnswered: false }))).toMatchObject({ kind: "redirect", reason: "details_required" });
    }
    expect(decidePortalAccess(staff("/portal/about-you/anything", { detailsAnswered: false }))).toEqual({ kind: "allow" });
  });

  it("an admin with two-step due and unanswered goes to MFA setup first", () => {
    const d = decidePortalAccess(
      staff("/portal/calendar", { churchRole: "admin", mfaRequiredFrom: "2027-01-15", detailsAnswered: false }),
    );
    expect(d).toMatchObject({ kind: "redirect", reason: "mfa_setup" });
  });

  it("answered on /portal/about-you redirects to /portal", () => {
    expect(decidePortalAccess(staff(ABOUT, { detailsAnswered: true }))).toEqual({
      kind: "redirect",
      to: "/portal",
      reason: "details_done",
    });
  });

  it("pending and unanswered goes to /portal/pending", () => {
    expect(decidePortalAccess(staff("/portal", { status: "pending", detailsAnswered: false }))).toEqual({
      kind: "redirect",
      to: "/portal/pending",
      reason: "pending",
    });
  });

  it("suspended and unanswered is signed out", () => {
    expect(decidePortalAccess(staff("/portal", { status: "suspended", detailsAnswered: false }))).toMatchObject({
      kind: "signout",
      reason: "blocked",
    });
  });

  it("unanswered on /api/portal/search gives 403 details_required", () => {
    expect(apiDenial(decidePortalAccess(staff("/api/portal/search", { detailsAnswered: false })))).toEqual({
      status: 403,
      body: { error: "forbidden", reason: "details_required" },
    });
  });

  it("guard: the digest, storage sweep, word draft and calendar feed routes stay exempt", () => {
    for (const path of [
      "/api/portal/digest",
      "/api/portal/storage-sweep",
      "/api/portal/push/drain",
      "/api/portal/word-drafts",
      "/api/portal/word-drafts/remind",
      "/api/portal/calendar/abc.ics",
    ]) {
      expect(decidePortalAccess(staff(path, { detailsAnswered: false }))).toEqual({ kind: "allow" });
    }
  });

  it("a next of //evil.com is reduced to /portal", () => {
    expect(decidePortalAccess(staff("//evil.com", { detailsAnswered: false }))).toEqual({
      kind: "redirect",
      to: "/portal/about-you?next=%2Fportal",
      reason: "details_required",
    });
  });
});

describe("sensitive ministry members", () => {
  it("staff in a sensitive ministry at aal1 with a factor go to verify", () => {
    expect(decidePortalAccess(staff("/portal/files", { sensitiveMember: true, aal: { current: "aal1", next: "aal2" } }))).toMatchObject({
      kind: "redirect",
      reason: "mfa_verify",
      to: "/portal/security/verify?next=%2Fportal%2Ffiles",
    });
  });

  it("staff in a sensitive ministry at aal1 without a factor go to setup", () => {
    expect(decidePortalAccess(staff("/portal/files", { sensitiveMember: true }))).toMatchObject({ kind: "redirect", reason: "mfa_setup" });
  });

  it("applies regardless of a future MFA date", () => {
    expect(decidePortalAccess(leader({ sensitiveMember: true, mfaRequiredFrom: "2099-01-01" }))).toMatchObject({ reason: "mfa_setup" });
  });

  it("is allowed at aal2", () => {
    expect(decidePortalAccess(staff("/portal/files", { sensitiveMember: true, aal: { current: "aal2", next: "aal2" } }))).toEqual({
      kind: "allow",
    });
  });

  it("sensitiveMember false or missing keeps today's staff behaviour", () => {
    expect(decidePortalAccess(staff("/portal/files", { sensitiveMember: false }))).toEqual({ kind: "allow" });
    expect(decidePortalAccess(staff("/portal/files"))).toEqual({ kind: "allow" });
  });
});

describe("viewAsGate", () => {
  const WRITES = ["POST", "PUT", "PATCH", "DELETE"];

  it("allows everything when not viewing", () => {
    for (const method of ["GET", "HEAD", ...WRITES]) {
      expect(viewAsGate({ viewing: false, method, path: "/portal/files" })).toEqual({ kind: "allow" });
      expect(viewAsGate({ viewing: false, method, path: "/portal/about-you" })).toEqual({ kind: "allow" });
    }
  });

  it("allows GET and HEAD while viewing", () => {
    for (const method of ["GET", "HEAD"]) {
      expect(viewAsGate({ viewing: true, method, path: "/portal/files" })).toEqual({ kind: "allow" });
      expect(viewAsGate({ viewing: true, method, path: "/api/portal/files" })).toEqual({ kind: "allow" });
    }
  });

  it("refuses POST, PUT, PATCH and DELETE under /portal and /api/portal while viewing", () => {
    for (const method of WRITES) {
      for (const path of ["/portal", "/portal/files", "/api/portal/files", "/portal/security/setup"]) {
        expect(viewAsGate({ viewing: true, method, path })).toEqual({ kind: "refuse" });
      }
    }
  });

  it("allows POST to the exit route only", () => {
    expect(VIEW_AS_EXIT_ROUTE).toBe("/api/portal/view-as/exit");
    expect(viewAsGate({ viewing: true, method: "POST", path: VIEW_AS_EXIT_ROUTE })).toEqual({ kind: "allow" });
    expect(viewAsGate({ viewing: true, method: "POST", path: "/api/portal/view-as/exit2" })).toEqual({ kind: "refuse" });
    expect(viewAsGate({ viewing: true, method: "POST", path: "/api/portal/view-as/exit/x" })).toEqual({ kind: "refuse" });
    expect(viewAsGate({ viewing: true, method: "POST", path: "/api/portal/view-as/start" })).toEqual({ kind: "refuse" });
  });

  it("sends About you to /portal while viewing", () => {
    expect(viewAsGate({ viewing: true, method: "GET", path: "/portal/about-you" })).toEqual({ kind: "redirect", to: "/portal" });
    expect(viewAsGate({ viewing: true, method: "HEAD", path: "/portal/about-you/x" })).toEqual({ kind: "redirect", to: "/portal" });
    expect(viewAsGate({ viewing: true, method: "GET", path: "/portal/about-yourself" })).toEqual({ kind: "allow" });
    expect(viewAsGate({ viewing: true, method: "POST", path: "/portal/about-you" })).toEqual({ kind: "refuse" });
  });
});
