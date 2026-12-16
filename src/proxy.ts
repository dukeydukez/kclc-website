import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  type AccessDecision,
  PORTAL_MODE_COOKIE,
  PORTAL_SEEN_COOKIE,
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
} from "@/lib/portal/access";
import type { Database } from "@/lib/portal/database.types";
import { logPortalNoticeOnce } from "@/lib/portal/log";
import { portalPublicEnv, portalSupabaseUrlOrUndefined } from "@/lib/portal/env";
import { portalContentSecurityPolicy } from "@/lib/portal/security-headers";
import { portalCookieOptions } from "@/lib/portal/session-cookies";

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

/** Turns a decision into the outgoing response, carrying any refreshed session cookies. */
function finish(
  request: NextRequest,
  decision: AccessDecision,
  session: Session,
  signedIn: boolean,
  nowMs: number,
): NextResponse {
  const path = request.nextUrl.pathname;
  let out = session.response;
  if (decision.kind !== "allow") {
    const denial = isPortalApiPath(path) ? apiDenial(decision) : null;
    out = denial
      ? NextResponse.json(denial.body, { status: denial.status })
      : NextResponse.redirect(new URL(decision.to, request.url));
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

  // my_access(), not a profiles select: profiles RLS is gated by mfa_satisfied().
  const [access, aal] = await Promise.all([
    supabase.schema("portal").rpc("my_access"),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  if (access.error || aal.error) {
    console.error("[portal proxy] access lookup failed", {
      access: access.error?.code ?? null,
      aal: aal.error?.name ?? null,
    });
  }
  const row = access.data?.[0];

  const decision = decidePortalAccess({
    ...base,
    signedIn: true,
    accessError: Boolean(access.error || aal.error),
    status: row?.status,
    churchRole: row?.church_role,
    mfaRequiredFrom: row?.mfa_required_from ?? null,
    detailsAnswered: detailsAnsweredFrom(row),
    sensitiveMember: sensitiveMemberFrom(row),
    aal: aal.data ? { current: aal.data.currentLevel, next: aal.data.nextLevel } : undefined,
    sessionMode: parseSessionMode(request.cookies.get(PORTAL_MODE_COOKIE)?.value),
    lastActivityMs: parseLastActivity(request.cookies.get(PORTAL_SEEN_COOKIE)?.value),
  });

  if (decision.kind === "signout") {
    try {
      // Local scope clears this device's session before any network call.
      await supabase.auth.signOut({ scope: "local" });
    } catch (error) {
      console.error("[portal proxy] sign-out failed", error instanceof Error ? error.name : "unknown");
    }
  }

  return finish(request, decision, session, true, nowMs);
}

export const config = {
  matcher: ["/portal/:path*", "/api/portal/:path*"],
};
