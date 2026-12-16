import "server-only";
import { createHmac } from "node:crypto";
import { createPortalAdminClient } from "../supabase/admin";
import { portalEnv } from "../env";

// Durable throttle for the portal's sign-up, sign-in, magic-link and reset
// forms, and for the public contact and newsletter forms. The limits and the
// 1-hour window live in portal.record_auth_attempt(); this only builds the key
// and asks. Fails closed: any error refuses the attempt (as "unavailable").

export type AuthThrottleAction = "signup" | "signin" | "signin_ip" | "magic_link" | "reset";
export type FormThrottleAction = "contact" | "subscribe";
type ThrottleAction = AuthThrottleAction | FormThrottleAction | "push_save";

/**
 * "allowed": under the limit, and now counted. "limited": the limit is reached.
 * "unavailable": the check couldn't run (missing key, database error, a throw).
 * Both of the last two refuse the attempt; they differ only in the wording shown.
 */
export type ThrottleResult = "allowed" | "limited" | "unavailable";

// The key is an HMAC, not a bare hash: IPv4 addresses and known emails are few
// enough to reverse a plain SHA-256. SUPABASE_SECRET_KEY is the HMAC key, so the
// database never sees a raw IP or email and can't reverse what it stores.
function throttleKey(secret: string, action: ThrottleAction, ip: string, email: string | undefined): string {
  return createHmac("sha256", secret)
    .update(["portal-auth-throttle", action, ip, email ?? ""].join("\n"))
    .digest("hex");
}

async function allowAttempt(action: ThrottleAction, ip: string, email?: string): Promise<ThrottleResult> {
  try {
    const secret = portalEnv().secretKey;
    if (!secret) {
      console.error("[portal auth throttle] SUPABASE_SECRET_KEY is not set, attempt refused", action);
      return "unavailable";
    }
    const { data, error } = await createPortalAdminClient()
      .schema("portal")
      .rpc("record_auth_attempt", { p_action: action, p_key_hash: throttleKey(secret, action, ip, email) });
    if (error) {
      console.error("[portal auth throttle] check failed", action, error.code ?? "unknown");
      return "unavailable";
    }
    if (data === true) return "allowed";
    if (data === false) return "limited";
    console.error("[portal auth throttle] unexpected answer, attempt refused", action);
    return "unavailable";
  } catch (err) {
    console.error("[portal auth throttle] check threw", action, err instanceof Error ? err.name : "unknown");
    return "unavailable";
  }
}

/** "allowed" when this attempt is under its limit (and is now counted); otherwise why it was refused. */
export function allowAuthAttempt(action: AuthThrottleAction, ip: string, email?: string): Promise<ThrottleResult> {
  return allowAttempt(action, ip, email);
}

/**
 * Per-IP limit for the public contact and newsletter forms (5 an hour each).
 * Fails closed like the auth forms: contact sends staff email with attachments
 * and subscribe writes to beehiiv, so an outage refuses rather than letting a
 * flood through. The route tells "limited" (429) from "unavailable" (503).
 */
export function allowFormSubmission(action: FormThrottleAction, ip: string): Promise<ThrottleResult> {
  return allowAttempt(action, ip);
}

/**
 * Per-person limit for saving an alert subscription (10 an hour), keyed on the
 * signed-in person's id, never an IP. Fails closed like the others.
 */
export function allowPushSave(userId: string): Promise<ThrottleResult> {
  return allowAttempt("push_save", "", userId);
}
