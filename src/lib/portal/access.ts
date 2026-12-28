// Pure access rules for the staff portal. No I/O: src/proxy.ts gathers the
// facts (session, portal.my_access(), AAL, cookies) and applies the decision.
import type { AccountStatus, ChurchRole } from "./database.aliases";

export const PUBLIC_PORTAL_PATHS = [
  "/portal/sign-in",
  "/portal/sign-up",
  "/portal/forgot",
  "/portal/reset",
  "/portal/auth",
] as const;

/** "shared" (default) or "trusted" ("Keep me signed in on this device"). */
export const PORTAL_MODE_COOKIE = "portal_mode";
/** Last activity, epoch milliseconds. */
export const PORTAL_SEEN_COOKIE = "portal_seen";

export type SessionMode = "shared" | "trusted";

const HOUR_MS = 60 * 60 * 1000;
export const IDLE_LIMIT_MS: Readonly<Record<SessionMode, number>> = {
  shared: 12 * HOUR_MS,
  trusted: 30 * 24 * HOUR_MS,
};

const PORTAL_HOME = "/portal";
const SIGN_IN = "/portal/sign-in";
const PENDING = "/portal/pending";
const SECURITY = "/portal/security";
const MFA_SETUP = "/portal/security/setup";
const MFA_VERIFY = "/portal/security/verify";
/** The one-time "About you" screen every approved person answers once. */
export const ABOUT_YOU = "/portal/about-you";
const AUTH_LINKS = "/portal/auth";
const CALENDAR_FEED_PREFIX = "/api/portal/calendar/";
const DIGEST_ROUTE = "/api/portal/digest";
const STORAGE_SWEEP_ROUTE = "/api/portal/storage-sweep";
/** The per-minute alert sweep (Vercel Cron). */
export const PUSH_DRAIN_ROUTE = "/api/portal/push/drain";
/** The per-minute two-step change alert sweep (Vercel Cron). */
export const SECURITY_ALERTS_DRAIN_ROUTE = "/api/portal/security-alerts/drain";
export const WORD_DRAFTS_ROUTE = "/api/portal/word-drafts";
export const WORD_DRAFTS_REMIND_ROUTE = "/api/portal/word-drafts/remind";
/** Fixture-only screen for screenshots. Never public: see isDevPreview. */
export const DEV_PREVIEW_PATH = "/portal/preview";
const MFA_ROLES: readonly ChurchRole[] = ["super_admin", "admin", "leadership"];

// Supabase types the level as an open string; only "aal2" is ever trusted.
type AalLevel = "aal1" | "aal2" | (string & {}) | null;

export type AccessInput = {
  path: string;
  /** The request's own query string, including "?", used only to build `next`. */
  search?: string;
  signedIn: boolean;
  /** Undefined when signed in but portal.my_access() returned no row. */
  status?: AccountStatus;
  churchRole?: ChurchRole;
  mfaRequiredFrom?: string | null;
  /** my_access().details_answered_at is set. Undefined or false means not answered. */
  detailsAnswered?: boolean;
  /** my_access().sensitive_member: in a ministry with a sensitive folder. Undefined means false. */
  sensitiveMember?: boolean;
  /** Toronto calendar day, YYYY-MM-DD. */
  today: string;
  aal?: { current: AalLevel; next: AalLevel };
  sessionMode?: SessionMode;
  lastActivityMs?: number;
  nowMs: number;
  /** portal.my_access() (or the AAL lookup) failed. Never allow on error. */
  accessError?: boolean;
  /** process.env.NODE_ENV. Only "development" opens the fixture preview. */
  nodeEnv?: string;
};

export type DenyReason =
  | "signed_out"
  | "idle"
  | "blocked"
  | "access_error"
  | "already_signed_in"
  | "pending"
  | "approved"
  | "mfa_setup"
  | "mfa_verify"
  | "details_required"
  | "details_done";

export type AccessDecision =
  | { kind: "allow" }
  | { kind: "redirect"; to: string; reason: DenyReason }
  | { kind: "signout"; to: string; reason: DenyReason };

const ALLOW: AccessDecision = { kind: "allow" };
const redirect = (to: string, reason: DenyReason): AccessDecision => ({ kind: "redirect", to, reason });
const signout = (to: string, reason: DenyReason): AccessDecision => ({ kind: "signout", to, reason });

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function isPublicPortalPath(path: string): boolean {
  return PUBLIC_PORTAL_PATHS.some((p) => under(path, p));
}

/**
 * The fixture preview is reachable without a session only under `next dev`.
 * Production (and test, and an unknown environment) fall through to the normal
 * rules, and the page itself also calls notFound() in production.
 */
export function isDevPreview(path: string, nodeEnv: string | undefined): boolean {
  return nodeEnv === "development" && under(path, DEV_PREVIEW_PATH);
}

export function isPortalApiPath(path: string): boolean {
  return under(path, "/api/portal");
}

/** Calendar feeds use token auth (Task 11), so the session proxy skips them. */
export function isCalendarFeedPath(path: string): boolean {
  return path.startsWith(CALENDAR_FEED_PREFIX);
}

/** The weekly digest's cron route uses its own bearer secret, so the session proxy skips it. */
export function isDigestRoutePath(path: string): boolean {
  return path === DIGEST_ROUTE;
}

/** The hourly storage sweep's cron route uses the same bearer secret, so the session proxy skips it. */
export function isStorageSweepRoutePath(path: string): boolean {
  return path === STORAGE_SWEEP_ROUTE;
}

/** The alert drain's cron route uses the same bearer secret, so the session proxy skips it. Exact path only. */
export function isPushDrainRoutePath(path: string): boolean {
  return path === PUSH_DRAIN_ROUTE;
}

/** The two-step change alert sweep uses the same cron bearer secret, so the session proxy skips it. Exact path only. */
export function isSecurityAlertsDrainRoutePath(path: string): boolean {
  return path === SECURITY_ALERTS_DRAIN_ROUTE;
}

/** The Word This Week draft door and its reminder route use their own bearer secret, so the session proxy skips them. */
export function isWordDraftRoutePath(path: string): boolean {
  return path === WORD_DRAFTS_ROUTE || path === WORD_DRAFTS_REMIND_ROUTE;
}

/**
 * A same-origin path under /portal, or "/portal". Use for every `next` value,
 * both when building it here and when the sign-in page reads it back.
 */
export function safePortalNext(value: string | null | undefined): string {
  if (typeof value !== "string" || value.includes("\\")) return PORTAL_HOME;
  const pathPart = value.split(/[?#]/, 1)[0];
  const rest = value.slice(PORTAL_HOME.length);
  const boundaryOk = rest === "" || rest.startsWith("/") || rest.startsWith("?") || rest.startsWith("#");
  if (!value.startsWith(PORTAL_HOME) || !boundaryOk || pathPart.includes("//")) return PORTAL_HOME;
  return value;
}

export function parseSessionMode(value: string | undefined): SessionMode {
  return value === "trusted" ? "trusted" : "shared";
}

export function parseLastActivity(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const ms = Number(value);
  return Number.isSafeInteger(ms) && ms > 0 ? ms : undefined;
}

const torontoFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD in America/Toronto, matching the database's MFA date rule. */
export function torontoDate(ms: number): string {
  return torontoFormatter.format(new Date(ms));
}

function isIdle(i: AccessInput): boolean {
  // Email links (/portal/auth/*) must reach their token check even from a stale
  // session; the confirm route then starts a fresh one. Every other rule applies.
  if (i.lastActivityMs === undefined || under(i.path, AUTH_LINKS)) return false;
  const limit = IDLE_LIMIT_MS[i.sessionMode ?? "shared"];
  return i.nowMs - i.lastActivityMs > limit;
}

// Mirrors portal.mfa_satisfied(): for super admin, admin and leadership a missing date
// means due now (the database also refuses such a row since migration 0800).
// A member of a ministry with a sensitive folder needs two-step whatever their role or date.
function mfaDue(i: AccessInput): boolean {
  if (i.sensitiveMember === true) return true;
  if (!i.churchRole || !MFA_ROLES.includes(i.churchRole)) return false;
  if (!i.mfaRequiredFrom) return true;
  return i.mfaRequiredFrom.slice(0, 10) <= i.today;
}

/** `${base}?next=` the requested page, always through safePortalNext. */
function withNext(base: string, i: AccessInput): string {
  const next = safePortalNext(`${i.path}${i.search ?? ""}`);
  return `${base}?next=${encodeURIComponent(next)}`;
}

function signedOutDecision(i: AccessInput): AccessDecision {
  if (isPublicPortalPath(i.path)) return ALLOW;
  return redirect(withNext(SIGN_IN, i), "signed_out");
}

function approvedDecision(i: AccessInput): AccessDecision {
  if (i.path === PENDING) return redirect(PORTAL_HOME, "approved");
  if (under(i.path, SECURITY)) return ALLOW;
  if (mfaDue(i) && i.aal?.current !== "aal2") {
    return i.aal?.next === "aal2"
      ? redirect(withNext(MFA_VERIFY, i), "mfa_verify")
      : redirect(withNext(MFA_SETUP, i), "mfa_setup");
  }
  if (!i.detailsAnswered) {
    return under(i.path, ABOUT_YOU) ? ALLOW : redirect(withNext(ABOUT_YOU, i), "details_required");
  }
  if (under(i.path, ABOUT_YOU)) return redirect(PORTAL_HOME, "details_done");
  return ALLOW;
}

export function decidePortalAccess(i: AccessInput): AccessDecision {
  if (
    isCalendarFeedPath(i.path) ||
    isDigestRoutePath(i.path) ||
    isStorageSweepRoutePath(i.path) ||
    isPushDrainRoutePath(i.path) ||
    isSecurityAlertsDrainRoutePath(i.path) ||
    isWordDraftRoutePath(i.path)
  ) {
    return ALLOW;
  }
  if (isDevPreview(i.path, i.nodeEnv)) return ALLOW;
  if (!i.signedIn) return signedOutDecision(i);

  if (isIdle(i)) return signout(`${SIGN_IN}?idle=1`, "idle");
  if (i.accessError) {
    return isPublicPortalPath(i.path) ? ALLOW : redirect(`${SIGN_IN}?error=1`, "access_error");
  }
  if (i.status === "declined" || i.status === "suspended") {
    return signout(`${SIGN_IN}?blocked=1`, "blocked");
  }
  if (isPublicPortalPath(i.path)) {
    const entry = under(i.path, SIGN_IN) || under(i.path, "/portal/sign-up");
    return entry ? redirect(PORTAL_HOME, "already_signed_in") : ALLOW;
  }
  if (i.status !== "approved") {
    // "pending", or no profile row yet: fail closed to the pending page.
    return i.path === PENDING ? ALLOW : redirect(PENDING, "pending");
  }
  return approvedDecision(i);
}

export type ApiDenial = { status: 401 | 403 | 503; body: { error: string; reason: DenyReason } };

/** JSON equivalent of a non-allow decision, for /api/portal/* routes. */
export function apiDenial(decision: AccessDecision): ApiDenial | null {
  if (decision.kind === "allow") return null;
  const { reason } = decision;
  if (reason === "access_error") return { status: 503, body: { error: "unavailable", reason } };
  if (decision.kind === "signout" || reason === "signed_out") {
    return { status: 401, body: { error: "unauthenticated", reason } };
  }
  return { status: 403, body: { error: "forbidden", reason } };
}

/** The one write a viewing session may make: ending the view. Exact path only. */
export const VIEW_AS_EXIT_ROUTE = "/api/portal/view-as/exit";

/** The read-only GET route that opens a file while viewing as someone (Task 8). */
export const VIEW_AS_FILE_ROUTE = "/api/portal/view-as/file";

/** A link to that route. The route checks everything again; this only builds the URL. */
export function viewAsFileHref(source: "library" | "forum", id: string, kind: "view" | "download"): string {
  return `${VIEW_AS_FILE_ROUTE}?${new URLSearchParams({ source, id, kind }).toString()}`;
}
/**
 * Set on the request by the proxy only, when it ends a view that ran out, so the
 * page can say so once. The proxy strips any copy the browser sends.
 */
export const VIEW_ENDED_HEADER = "x-portal-view-ended";

export type ViewAsGate = { kind: "allow" } | { kind: "refuse" } | { kind: "redirect"; to: string };

/**
 * The read-only gate while a Super Admin views as someone. Reads pass, except
 * About you, which is the person's own one-time form. Every write is refused,
 * pages and API alike, except the exit route itself.
 */
export function viewAsGate(i: { viewing: boolean; method: string; path: string }): ViewAsGate {
  if (!i.viewing) return { kind: "allow" };
  const method = i.method.toUpperCase();
  if (method === "GET" || method === "HEAD") {
    return under(i.path, ABOUT_YOU) ? { kind: "redirect", to: PORTAL_HOME } : { kind: "allow" };
  }
  return i.path === VIEW_AS_EXIT_ROUTE ? { kind: "allow" } : { kind: "refuse" };
}

/** The proxy's answer to a write while viewing, for pages and API alike. */
export const READ_ONLY_DENIAL = { status: 403, body: { error: "read_only", reason: "view_as" } } as const;
