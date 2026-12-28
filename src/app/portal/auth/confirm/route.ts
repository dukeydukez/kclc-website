import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { PORTAL_MODE_COOKIE, PORTAL_SEEN_COOKIE, safePortalNext } from "@/lib/portal/access";
import { notifyAdminsOfSignup } from "@/lib/portal/auth/notify-admins";
import { logPortalFailure } from "@/lib/portal/log";
import { nudgePushDrain } from "@/lib/portal/push/nudge";
import { portalCookieOptions } from "@/lib/portal/session-cookies";
import { createPortalServerClient } from "@/lib/portal/supabase/server";
import { serviceRoleRefusal } from "@/lib/portal/view-as/viewer";

const ALLOWED_TYPES = ["signup", "email", "recovery", "magiclink", "invite"] as const;
type ConfirmType = (typeof ALLOWED_TYPES)[number];

const isAllowedType = (value: string | null): value is ConfirmType =>
  ALLOWED_TYPES.some((t) => t === value);

const TOKEN_HASH = /^[A-Za-z0-9_-]{1,512}$/;

function destination(type: ConfirmType, next: string | null): string {
  if (type === "signup") return "/portal/pending";
  // Invited people set their first password on the reset page.
  if (type === "recovery" || type === "invite") return "/portal/reset";
  return safePortalNext(next);
}

const to = (request: NextRequest, path: string) => NextResponse.redirect(new URL(path, request.url));

/** Email link landing: verifies the token hash, starts the session and routes onward. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const type = searchParams.get("type");
  const tokenHash = searchParams.get("token_hash");
  if (!isAllowedType(type) || !tokenHash || !TOKEN_HASH.test(tokenHash)) {
    return to(request, "/portal/sign-in?error=1");
  }

  // Read before verifyOtp swaps the session: an admin viewing as someone who opens a
  // sign-up link (or a session whose view state can't be read) still gets signed in, but nothing
  // service-role runs from their session.
  const refused = (await serviceRoleRefusal()) !== null;

  let userId: string | undefined;
  try {
    const supabase = await createPortalServerClient();
    const { data, error } = await supabase.auth.verifyOtp({ type: type satisfies EmailOtpType, token_hash: tokenHash });
    if (error || !data?.user) {
      console.error("[portal confirm] verification failed", error?.code ?? "no_user");
      return to(request, "/portal/sign-in?error=1");
    }
    userId = data.user.id;
  } catch (err) {
    console.error("[portal confirm] verification threw", err instanceof Error ? err.name : "unknown");
    return to(request, "/portal/sign-in?error=1");
  }

  if (type === "signup") {
    try {
      if (!refused) await notifyAdminsOfSignup(userId);
    } catch (err) {
      // notifyAdminsOfSignup never throws by contract; this guards the redirect regardless.
      console.error("[portal confirm] admin email failed", err instanceof Error ? err.name : "unknown");
    }
    try {
      // The confirmed sign-up queued the super admins' alert; send it now.
      // The drain runs in this process with the service role; the cron sweep delivers later.
      if (!refused) nudgePushDrain();
    } catch (err) {
      // nudgePushDrain never throws by contract; this guards the redirect regardless.
      logPortalFailure("confirm alert nudge", err);
    }
  }

  const response = to(request, destination(type, searchParams.get("next")));
  response.cookies.set(PORTAL_MODE_COOKIE, "shared", portalCookieOptions());
  response.cookies.set(PORTAL_SEEN_COOKIE, String(Date.now()), portalCookieOptions());
  return response;
}
