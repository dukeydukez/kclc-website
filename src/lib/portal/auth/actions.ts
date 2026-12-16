"use server";

// Sign-up, sign-in, magic-link and reset throttles are durable: each attempt
// goes through portal.record_auth_attempt() (via the server-only admin client,
// in ./throttle), which counts across every instance and survives cold starts.
// Limits per hour: 20 sign-ups per IP (counted only after Turnstile passes, so
// a shared church Wi-Fi isn't locked out by bots); 10 sign-ins and 5 magic
// links or resets per IP plus email; and 30 sign-ins per IP across all emails.
// The key is an HMAC of IP (IPv6 as its /64) and normalized email, so no raw
// IP or email is stored. If the check can't run it fails closed with a "try
// again shortly" answer. Supabase Auth's own rate limits stay as the backstop.
// Refused attempts aren't counted, and no answer here reveals whether an
// account exists.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp } from "@/lib/announcements/rate-limit";
import { verifyTurnstile } from "@/lib/announcements/turnstile";
import { PORTAL_MODE_COOKIE, PORTAL_SEEN_COOKIE, safePortalNext, type SessionMode } from "../access";
import { portalEnv } from "../env";
import { logPortalFailure } from "../log";
import { subscriptionInputSchema } from "../push/schema";
import { portalCookieOptions } from "../session-cookies";
import { createPortalServerClient } from "../supabase/server";
import { allowAuthAttempt, type ThrottleResult } from "./throttle";
import {
  type ActionResult,
  emailOnlySchema,
  fieldErrorsOf,
  formValues,
  newPasswordSchema,
  parseMinistries,
  signInSchema,
  signUpSchema,
} from "./schema";

// Copy shown to people. Neutral wording: no message reveals whether an account exists.
const TOO_MANY = "Too many attempts. Try again in an hour.";
const THROTTLE_UNAVAILABLE = "We couldn’t check that just now. Please try again shortly.";
const BAD_SIGN_IN = "That email and password don’t match.";
const FIX_FIELDS = "Check the highlighted fields.";
const GENERIC = "Something went wrong. Please try again.";
const SIGN_UP_SENT =
  "Check your email. If this address can be used for a new account, we’ve sent a link to confirm it. Already have an account? Sign in instead.";
const MAGIC_LINK_SENT = "Check your email. If there’s a staff portal account for that address, we’ve sent a sign-in link.";
const RESET_SENT =
  "Check your email. If there’s a staff portal account for that address, we’ve sent a link to reset your password.";

const VERIFY_FIRST = "For your security, verify your two-step code first, then reset your password.";
const VERIFY_LINK = { href: "/portal/security/verify?next=/portal/reset", label: "Verify my code" };
// A session at aal1 with a verified factor can't change its password.
const STEP_UP = new Set(["insufficient_aal", "reauthentication_needed"]);

const TURNSTILE_ACTION = "portal-signup";
const CONFIRM_PATH = "/portal/auth/confirm";

const fail = (error: string, fieldErrors?: Record<string, string>): ActionResult =>
  fieldErrors ? { ok: false, error, fieldErrors } : { ok: false, error };

/** The refusal for a throttle answer other than "allowed" (both fail closed). */
const refused = (result: Exclude<ThrottleResult, "allowed">): ActionResult =>
  fail(result === "limited" ? TOO_MANY : THROTTLE_UNAVAILABLE);

async function requestIp(): Promise<string> {
  return clientIp(new Request("http://portal.local", { headers: await headers() }));
}

function confirmUrl(next?: string): string {
  const base = `${portalEnv().siteUrl.replace(/\/+$/, "")}${CONFIRM_PATH}`;
  return next === undefined ? base : `${base}?next=${encodeURIComponent(safePortalNext(next))}`;
}

async function startPortalSession(mode: SessionMode): Promise<void> {
  const store = await cookies();
  store.set(PORTAL_MODE_COOKIE, mode, portalCookieOptions());
  store.set(PORTAL_SEEN_COOKIE, String(Date.now()), portalCookieOptions());
}

const ALREADY_EXISTS = new Set(["user_already_exists", "email_exists"]);

export async function signUp(formData: FormData): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(formValues(formData));
  if (!parsed.success) return fail(FIX_FIELDS, fieldErrorsOf(parsed.error));
  const input = parsed.data;

  const ip = await requestIp();

  // Turnstile is checked here, by the portal, and the token is spent. Keep
  // Supabase Auth CAPTCHA off: no auth call passes `captchaToken`, and only this
  // form renders Turnstile, so turning it on would break sign-up, sign-in, magic
  // link and reset. The controls are this check plus the Supabase Auth rate
  // limits. Enabling Auth CAPTCHA needs Turnstile on every auth form and
  // `captchaToken` passed to each auth call first (Phase 2).
  const check = await verifyTurnstile(input.turnstileToken, ip, TURNSTILE_ACTION);
  if (check === "fail") return fail("The security check didn’t pass. Please try again.");
  if (check === "unavailable") console.error("[portal signup] Turnstile unavailable, sign-up allowed without a check");

  // Counted after Turnstile, so failed bot attempts don't use up the IP's allowance.
  const throttle = await allowAuthAttempt("signup", ip);
  if (throttle !== "allowed") return refused(throttle);

  try {
    const supabase = await createPortalServerClient();
    const { error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo: confirmUrl(),
        // Keys read by portal.handle_new_user() in the identity migration.
        data: {
          full_name: input.fullName,
          phone: input.phone ?? null,
          role_title: input.roleTitle ?? null,
          requested_ministries: parseMinistries(input.ministries),
        },
      },
    });
    if (error && !ALREADY_EXISTS.has(error.code ?? "")) {
      console.error("[portal signup] sign-up failed", error.code ?? error.name);
      return fail(GENERIC);
    }
    return { ok: true, message: SIGN_UP_SENT };
  } catch (err) {
    console.error("[portal signup] sign-up threw", err instanceof Error ? err.name : "unknown");
    return fail(GENERIC);
  }
}

export async function signIn(formData: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    const errors = fieldErrorsOf(parsed.error);
    return errors.email || errors.password ? fail(BAD_SIGN_IN) : fail(GENERIC);
  }
  const { email, password, keepSignedIn, next } = parsed.data;

  const ip = await requestIp();
  // One cap per IP across every email, then one per IP plus email.
  const perIp = await allowAuthAttempt("signin_ip", ip);
  if (perIp !== "allowed") return refused(perIp);
  const perAccount = await allowAuthAttempt("signin", ip, email);
  if (perAccount !== "allowed") return refused(perAccount);

  let signedIn = false;
  try {
    const supabase = await createPortalServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    signedIn = !error && Boolean(data?.user);
  } catch (err) {
    console.error("[portal signin] sign-in threw", err instanceof Error ? err.name : "unknown");
    return fail(GENERIC);
  }
  // Unconfirmed, wrong password and unknown email all read the same.
  // Declined and suspended accounts are signed out by the proxy on the next request.
  if (!signedIn) return fail(BAD_SIGN_IN);

  await startPortalSession(keepSignedIn ? "trusted" : "shared");
  redirect(safePortalNext(next));
}

export async function sendMagicLink(formData: FormData): Promise<ActionResult> {
  const parsed = emailOnlySchema.safeParse(formValues(formData));
  if (!parsed.success) return fail(FIX_FIELDS, fieldErrorsOf(parsed.error));
  const { email, next } = parsed.data;

  const ip = await requestIp();
  const throttle = await allowAuthAttempt("magic_link", ip, email);
  if (throttle !== "allowed") return refused(throttle);

  try {
    const supabase = await createPortalServerClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: confirmUrl(next ?? "/portal") },
    });
    // otp_disabled is how Supabase answers an unknown address here: expected, not logged.
    if (error && error.code !== "otp_disabled") console.error("[portal magic link] failed", error.code ?? error.name);
  } catch (err) {
    console.error("[portal magic link] threw", err instanceof Error ? err.name : "unknown");
  }
  return { ok: true, message: MAGIC_LINK_SENT };
}

export async function requestReset(formData: FormData): Promise<ActionResult> {
  const parsed = emailOnlySchema.safeParse(formValues(formData));
  if (!parsed.success) return fail(FIX_FIELDS, fieldErrorsOf(parsed.error));
  const { email } = parsed.data;

  const ip = await requestIp();
  const throttle = await allowAuthAttempt("reset", ip, email);
  if (throttle !== "allowed") return refused(throttle);

  try {
    const supabase = await createPortalServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: confirmUrl() });
    if (error && error.code !== "user_not_found") console.error("[portal reset] failed", error.code ?? error.name);
  } catch (err) {
    console.error("[portal reset] threw", err instanceof Error ? err.name : "unknown");
  }
  return { ok: true, message: RESET_SENT };
}

export async function updatePassword(formData: FormData): Promise<ActionResult> {
  const parsed = newPasswordSchema.safeParse(formValues(formData));
  if (!parsed.success) return fail(FIX_FIELDS, fieldErrorsOf(parsed.error));

  try {
    const supabase = await createPortalServerClient();
    const { data } = await supabase.auth.getUser();
    if (!data?.user) return fail("Your reset link has expired. Request a new one.");
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) {
      if (error.code === "same_password") return fail(FIX_FIELDS, { password: "Choose a password you haven’t used here before." });
      if (error.code === "weak_password") return fail(FIX_FIELDS, { password: "Choose a stronger password." });
      if (STEP_UP.has(error.code ?? "")) return { ok: false, error: VERIFY_FIRST, link: VERIFY_LINK };
      console.error("[portal reset] update failed", error.code ?? error.name);
      return fail(GENERIC);
    }
  } catch (err) {
    console.error("[portal reset] update threw", err instanceof Error ? err.name : "unknown");
    return fail(GENERIC);
  }
  await startPortalSession("shared");
  redirect("/portal");
}

/**
 * The hidden push fields SignOutButton fills, parsed with the same schema as a
 * save. Null when any is missing or malformed: the forget is then skipped.
 */
function pushFieldsOf(formData: FormData | undefined) {
  if (!formData) return null;
  const parsed = subscriptionInputSchema.safeParse({
    endpoint: formData.get("push_endpoint"),
    keys: { p256dh: formData.get("push_p256dh"), auth: formData.get("push_auth") },
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Tapped Sign out. While the session still exists, forgets this device's alert
 * subscription (never blocking: a refused forget self-heals, because the device
 * has already unsubscribed and the next send gets 410). Idle sign-out never
 * comes through here, so it keeps alerts. Two-step is never skipped to make
 * the forget succeed.
 */
export async function signOut(formData?: FormData): Promise<void> {
  const device = pushFieldsOf(formData instanceof FormData ? formData : undefined);
  try {
    const supabase = await createPortalServerClient();
    if (device) {
      try {
        const { error } = await supabase.schema("portal").rpc("forget_push_endpoint", {
          p_endpoint: device.endpoint,
          p_p256dh: device.keys.p256dh,
          p_auth: device.keys.auth,
        });
        if (error) logPortalFailure("signout push forget", error);
      } catch (err) {
        logPortalFailure("signout push forget", err);
      }
    }
    // Sensitive unlocks are tied to this session id; end them server-side
    // before the session goes, so a copied session token can't reopen them.
    try {
      const { error } = await supabase.schema("portal").rpc("lock_my_session_sensitive_folders");
      if (error) logPortalFailure("signout sensitive lock", error);
    } catch (err) {
      logPortalFailure("signout sensitive lock", err);
    }
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) console.error("[portal signout] failed", error.code ?? error.name);
  } catch (err) {
    console.error("[portal signout] threw", err instanceof Error ? err.name : "unknown");
  }
  const store = await cookies();
  store.set(PORTAL_MODE_COOKIE, "", { ...portalCookieOptions(), maxAge: 0 });
  store.set(PORTAL_SEEN_COOKIE, "", { ...portalCookieOptions(), maxAge: 0 });
  redirect("/portal/sign-in");
}
