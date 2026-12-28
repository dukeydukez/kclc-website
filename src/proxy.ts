import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  type AccessDecision,
  PORTAL_MODE_COOKIE,
  PORTAL_SEEN_COOKIE,
  READ_ONLY_DENIAL,
  VIEW_ENDED_HEADER,
  apiDenial,
  decidePortalAccess,
  isCalendarFeedPath,
  isDigestRoutePath,
  isStorageSweepRoutePath,
  isPushDrainRoutePath,
  isWordDraftRoutePath,
  isPortalApiPath,
  parseLastActivity,
  parseSessionMode,
  torontoDate,
  viewAsGate,
} from "@/lib/portal/access";
import type { Database } from "@/lib/portal/database.types";
import { logPortalFailure, logPortalNoticeOnce } from "@/lib/portal/log";
import { portalPublicEnv, portalSupabaseUrlOrUndefined } from "@/lib/portal/env";
import { portalContentSecurityPolicy } from "@/lib/portal/security-headers";
import { portalCookieOptions } from "@/lib/portal/session-cookies";
import { viewRowIsBroken, viewStateFrom } from "@/lib/portal/view-as/state";

type Session = { response: NextResponse; cacheHeaders: Record<string, string>; csp: string | null };

/**
 * Portal pages get a CSP with a fresh nonce per request. It goes on the
 * request too: Next reads it there and adds the nonce to its inline bootstrap
 * scripts. API paths keep the static, nonce-free policy from next.config.ts.
 */
function pageCsp(request: NextRequest): string | null {
  if (isPortalApiPath(request.nextUrl.pathname)) return null;
  const nonce = btoa(crypto.randomUUID());
  const csp = portalContentSecurityPolicy({
    supabaseUrl: portalSupabaseUrlOrUndefined(),
    dev: process.env.NODE_ENV === "development",
    nonce,
  });
  request.headers.set("content-security-policy", csp);
  request.headers.set("x-nonce", nonce);
  return csp;
}

/**
 * Whether the person has answered About you. A row without the key means the
 * migration isn't applied yet: count it as answered (and say so) so the portal
 * stays usable. The notice is logged once per process, not on every request.
 * A missing row is false; the pending rule decides that case.
 */
export function detailsAnsweredFrom(row: Record<string, unknown> | null | undefined): boolean {
  if (!row) return false;
  if (!("details_answered_at" in row)) {
    logPortalNoticeOnce("my_access has no details_answered_at; migration not applied");
    return true;
  }
  return Boolean(row.details_answered_at);
}

/**
 * Whether the person is in a ministry with a sensitive folder, which makes
 * two-step due. A row without the key means the migration isn't applied yet:
 * count it as false (today's behaviour) and say so once per process.
 */
export function sensitiveMemberFrom(row: Record<string, unknown> | null | undefined): boolean {
  if (!row) return false;
  if (!("sensitive_member" in row)) {
    logPortalNoticeOnce("my_access has no sensitive_member; migration not applied");
    return false;
  }
  return row.sensitive_member === true;
}

/** Redirects, denials and anything carrying a cookie must never sit in a shared cache. */
const NO_STORE = "private, no-store";

/**
 * An access decision, the read-only gate's refusal while viewing as someone, or
 * "unavailable": a write refused because the view state couldn't be read.
 */
type Outcome = AccessDecision | { kind: "refuse" } | { kind: "unavailable" };

/** Same shape as apiDenial() gives an access_error, the proxy's existing fail-closed answer. */
const UNAVAILABLE = { status: 503, body: { error: "unavailable", reason: "access_error" } } as const;

function isReadMethod(method: string): boolean {
  const m = method.toUpperCase();
  return m === "GET" || m === "HEAD";
}

/** Turns a decision into the outgoing response, carrying any refreshed session cookies. */
function finish(
  request: NextRequest,
  decision: Outcome,
  session: Session,
  signedIn: boolean,
  nowMs: number,
): NextResponse {
  const path = request.nextUrl.pathname;
  let out = session.response;
  if (decision.kind === "refuse") {
    out = NextResponse.json(READ_ONLY_DENIAL.body, { status: READ_ONLY_DENIAL.status });
  } else if (decision.kind === "unavailable") {
    out = NextResponse.json(UNAVAILABLE.body, { status: UNAVAILABLE.status });
  } else if (decision.kind !== "allow") {
    const denial = isPortalApiPath(path) ? apiDenial(decision) : null;
    out = denial
      ? NextResponse.json(denial.body, { status: denial.status })
      : NextResponse.redirect(new URL(decision.to, request.url));
  }
  if (decision.kind !== "allow") {
    for (const cookie of session.response.cookies.getAll()) out.cookies.set(cookie);
    for (const [key, value] of Object.entries(session.cacheHeaders)) out.headers.set(key, value);
  }

  if (decision.kind === "signout") {
    // Belt and braces: expire every Supabase auth cookie the browser sent.
    for (const { name } of request.cookies.getAll()) {
      if (name.startsWith("sb-")) out.cookies.set(name, "", { path: "/", maxAge: 0 });
    }
    out.cookies.set(PORTAL_SEEN_COOKIE, "", { ...portalCookieOptions(), maxAge: 0 });
    out.cookies.set(PORTAL_MODE_COOKIE, "", { ...portalCookieOptions(), maxAge: 0 });
  } else if (signedIn) {
    out.cookies.set(PORTAL_SEEN_COOKIE, String(nowMs), portalCookieOptions());
  } else if (request.cookies.has(PORTAL_SEEN_COOKIE)) {
    // A stale value must not idle-out the next sign-in on this device.
    out.cookies.set(PORTAL_SEEN_COOKIE, "", { ...portalCookieOptions(), maxAge: 0 });
  }

  if (decision.kind !== "allow" || out.cookies.getAll().length > 0) {
    out.headers.set("Cache-Control", NO_STORE);
  }
  if (session.csp) out.headers.set("Content-Security-Policy", session.csp);
  return out;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  if (
    isCalendarFeedPath(pathname) ||
    isDigestRoutePath(pathname) ||
    isStorageSweepRoutePath(pathname) ||
    isPushDrainRoutePath(pathname) ||
    isWordDraftRoutePath(pathname)
  ) {
    return NextResponse.next();
  }

  const nowMs = Date.now();
  const base = { path: pathname, search, today: torontoDate(nowMs), nowMs, nodeEnv: process.env.NODE_ENV };
  // Before the first NextResponse.next(): it copies the request headers.
  // Only the proxy may say a view ended; never pass on a copy the browser sent.
  request.headers.delete(VIEW_ENDED_HEADER);
  const csp = pageCsp(request);
  const session: Session = { response: NextResponse.next({ request }), cacheHeaders: {}, csp };

  let env: ReturnType<typeof portalPublicEnv>;
  try {
    env = portalPublicEnv();
  } catch {
    console.error("[portal proxy] Supabase configuration is missing");
    const decision = decidePortalAccess({ ...base, signedIn: true, accessError: true });
    return finish(request, decision, session, false, nowMs);
  }

  const supabase = createServerClient<Database>(env.supabaseUrl, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        session.response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          session.response.cookies.set(name, value, options);
        }
        session.cacheHeaders = { ...session.cacheHeaders, ...headers };
        for (const [key, value] of Object.entries(headers)) session.response.headers.set(key, value);
      },
    },
  });

  // Must come straight after creating the client: it refreshes the session.
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const signedIn = !claimsError && Boolean(claimsData?.claims?.sub);

  if (!signedIn) {
    return finish(request, decidePortalAccess({ ...base, signedIn: false }), session, false, nowMs);
  }

  // my_view_state(), not my_access(): while viewing, my_access() describes the
  // person being viewed, and the gates below judge the signed-in session only.
  const [viewRead, aal] = await Promise.all([
    supabase.schema("portal").rpc("my_view_state"),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  if (viewRead.error || aal.error) {
    console.error("[portal proxy] access lookup failed", {
      access: viewRead.error?.code ?? null,
      aal: aal.error?.name ?? null,
    });
  }
  const row = viewRead.data?.[0];
  // Viewing someone the app can't describe: fail closed, never the admin's own view.
  const broken = viewRowIsBroken(row);
  if (broken) logPortalFailure("proxy view state", { code: "view_state_malformed" });
  const state = viewStateFrom(row);

  if (state.lapsed) {
    await endViewAs(supabase, state.lapsed);
    if (state.lapsed === "expired") flagViewEnded(request, session);
  }
  const viewing = state.viewingAs !== null;

  const decision = decidePortalAccess({
    ...base,
    signedIn: true,
    accessError: Boolean(viewRead.error || aal.error || broken),
    status: state.real.status,
    churchRole: state.real.churchRole,
    mfaRequiredFrom: state.real.mfaRequiredFrom,
    detailsAnswered: detailsAnsweredFrom(row),
    sensitiveMember: sensitiveMemberFrom(row),
    aal: aal.data ? { current: aal.data.currentLevel, next: aal.data.nextLevel } : undefined,
    sessionMode: parseSessionMode(request.cookies.get(PORTAL_MODE_COOKIE)?.value),
    lastActivityMs: parseLastActivity(request.cookies.get(PORTAL_SEEN_COOKIE)?.value),
  });

  if (decision.kind === "signout") {
    // End the view first: once signed out, end_view_as() can't name the session.
    if (viewing) await endViewAs(supabase, "idle");
    try {
      // Local scope clears this device's session before any network call.
      await supabase.auth.signOut({ scope: "local" });
    } catch (error) {
      console.error("[portal proxy] sign-out failed", error instanceof Error ? error.name : "unknown");
    }
    return finish(request, decision, session, true, nowMs);
  }

  // A signed-in session whose view state can't be read might be viewing as
  // someone. decidePortalAccess still allows public pages (sign-in, reset) on
  // an access error, so refuse writes there: 503, the same answer an API gets
  // for access_error, since nothing says this session is viewing. Signed-out
  // visitors never reach this line.
  if (decision.kind === "allow" && (viewRead.error || broken) && !isReadMethod(request.method)) {
    return finish(request, { kind: "unavailable" }, session, true, nowMs);
  }

  if (decision.kind !== "allow" || !viewing) return finish(request, decision, session, true, nowMs);

  const gate = viewAsGate({ viewing, method: request.method, path: pathname });
  if (gate.kind === "refuse") return finish(request, gate, session, true, nowMs);
  if (gate.kind === "redirect") {
    return finish(request, { kind: "redirect", to: gate.to, reason: "details_done" }, session, true, nowMs);
  }
  return finish(request, decision, session, true, nowMs);
}

type PortalClient = ReturnType<typeof createServerClient<Database>>;

/** Ends this session's view-as row. A failure is logged, never fatal: the database stops honouring the row anyway. */
async function endViewAs(supabase: PortalClient, reason: "expired" | "access" | "idle"): Promise<void> {
  try {
    const { error } = await supabase.schema("portal").rpc("end_view_as", { p_reason: reason });
    if (error) logPortalFailure("proxy end view as", error);
  } catch (error) {
    logPortalFailure("proxy end view as", error);
  }
}

/**
 * Tells the page the view ran out, so it shows "View as ended after 30 minutes."
 * once. Rebuilds the pass-through response the way setAll() does, so the header
 * reaches the page, keeping any cookies and cache headers already set.
 * Only the proxy sees the lapse: once the daily prune has swept the row,
 * view_lapsed is null and no notice shows (accepted).
 */
function flagViewEnded(request: NextRequest, session: Session): void {
  request.headers.set(VIEW_ENDED_HEADER, "expired");
  const previous = session.response;
  session.response = NextResponse.next({ request });
  for (const cookie of previous.cookies.getAll()) session.response.cookies.set(cookie);
  for (const [key, value] of Object.entries(session.cacheHeaders)) session.response.headers.set(key, value);
}

export const config = {
  matcher: ["/portal/:path*", "/api/portal/:path*"],
};
