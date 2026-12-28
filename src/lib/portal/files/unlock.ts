"use server";

// The only way into a sensitive folder: a fresh two-step code on the unlock
// screen. Order matters and each step is tested:
//   1. Zod   2. signed in   3. the folder is visible and sensitive
//   4. begin_sensitive_unlock_attempt (the attempt limit, recorded first)
//   5. a verified TOTP factor   6. challengeAndVerify on the cookie-bound client
//   7. a wrong code records the failure   8. grant_sensitive_unlock, with the
//      factor id just verified. The database grants only when that is the
//      person's one verified factor and it is at least a day old (security
//      review H1); otherwise it records a refusal and returns null.
// The admin client is used for exactly one call here, the grant (service_role
// only), and only after the code verified. Supabase's text never reaches the
// result or the logs.
import { revalidatePath } from "next/cache";
import type { ActionResult } from "../auth/schema";
import { planTotpSetup } from "../security/factors";
import { createPortalAdminClient } from "../supabase/admin";
import { allowed } from "./checks";
import { isSensitiveFolder } from "./record";
import { SENSITIVE_COPY, lockAt, pauseEnds, unlockInputSchema } from "./sensitive";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { type FilesCaller, filesCaller, logFilesFailure } from "./session";

export type UnlockResult =
  | { ok: true; until: string }
  | {
      ok: false;
      reason: "invalid" | "not_found" | "paused" | "no_factor" | "wrong_code" | "factor_too_new" | "error";
      message: string;
    };

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const INVALID = "Enter the 6-digit code from your authenticator app.";
const NOT_FOUND = "We couldn’t find that folder.";
const GENERIC = "Something went wrong. Please try again.";
const FILES = "/portal/files";

type Failure = Extract<UnlockResult, { ok: false }>;
const fail = (reason: Failure["reason"], message: string): Failure => ({ ok: false, reason, message });

type Grant = "granted" | "refused" | "error";

/**
 * Step 8: the caller's own session, from the verified token, then the grant
 * for the factor that was just verified. "refused" when the database turned
 * the factor down (it has recorded that); "error" on any other failure.
 */
async function grant(caller: FilesCaller, folderId: string, factorId: string): Promise<Grant> {
  const { data, error } = await caller.supabase.auth.getClaims();
  const claims = data?.claims;
  const session = typeof claims?.session_id === "string" ? claims.session_id : null;
  if (error || !claims || claims.sub !== caller.uid || !session) {
    logFilesFailure("unlock claims", error ?? { code: "claims_mismatch" });
    return "error";
  }
  const granted = await createPortalAdminClient()
    .schema("portal")
    .rpc("grant_sensitive_unlock", { p_profile: caller.uid, p_session: session, p_folder: folderId, p_factor: factorId });
  if (granted.error) {
    logFilesFailure("unlock grant", granted.error);
    return "error";
  }
  return typeof granted.data === "string" && granted.data ? "granted" : "refused";
}

/** The unlock's end in database time; the window length from now if that read fails. */
async function untilOf(caller: FilesCaller, folderId: string): Promise<string> {
  const { data, error } = await caller.supabase.schema("portal").rpc("current_unlock_until", { p_folder: folderId });
  if (!error && typeof data === "string" && data) return data;
  if (error) logFilesFailure("unlock end read", error);
  return lockAt(new Date()).toISOString();
}

export async function unlockSensitiveFolder(input: { folderId: string; code: string }): Promise<UnlockResult> {
  const parsed = unlockInputSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", INVALID);
  const folderId = parsed.data.folderId.toLowerCase();
  // The grant is a service-role write the viewing database rules can't see: refuse first.
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return fail("error", readOnly.error);
  try {
    const caller = await filesCaller();
    if (!caller) return fail("error", SIGNED_OUT);
    if (!(await allowed(caller, "can_see_folder", folderId)) || !(await isSensitiveFolder(caller, folderId))) {
      return fail("not_found", NOT_FOUND);
    }

    const attempt = await caller.supabase.schema("portal").rpc("begin_sensitive_unlock_attempt", { p_folder: folderId });
    // 42501: refused by the database (defence in depth: can_see_folder already hides the folder from anyone else).
    if (attempt.error?.code === "42501") return fail("not_found", NOT_FOUND);
    if (attempt.error) throw attempt.error;
    if (attempt.data !== true) return fail("paused", SENSITIVE_COPY.paused(pauseEnds(new Date())));

    const factors = await caller.supabase.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    const factorId = planTotpSetup(factors.data?.all ?? []).verifiedId;
    if (!factorId) return fail("no_factor", SENSITIVE_COPY.needsTwoStep);

    const verified = await caller.supabase.auth.mfa.challengeAndVerify({ factorId, code: parsed.data.code });
    if (verified.error) {
      const recorded = await caller.supabase.schema("portal").rpc("record_sensitive_unlock_failure", { p_folder: folderId });
      if (recorded.error) logFilesFailure("unlock failure record", recorded.error);
      return fail("wrong_code", SENSITIVE_COPY.wrongCode);
    }

    const granted = await grant(caller, folderId, factorId);
    if (granted === "refused") return fail("factor_too_new", SENSITIVE_COPY.factorTooNew);
    if (granted === "error") return fail("error", GENERIC);
    const until = await untilOf(caller, folderId);
    revalidatePath(FILES, "layout");
    return { ok: true, until };
  } catch (err) {
    logFilesFailure("unlock", err);
    return fail("error", GENERIC);
  }
}

/** Ends every live unlock the caller holds, recording a lock for each. */
export async function lockSensitiveFolders(): Promise<ActionResult> {
  try {
    const caller = await filesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { error } = await caller.supabase.schema("portal").rpc("lock_my_sensitive_folders");
    if (error) {
      logFilesFailure("lock folders", error);
      return { ok: false, error: GENERIC };
    }
  } catch (err) {
    logFilesFailure("lock folders", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(FILES, "layout");
  return { ok: true };
}
