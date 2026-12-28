import "server-only";
import { createPortalAdminClient } from "../supabase/admin";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { logFailure } from "./guard";

/** True while a Super Admin is viewing as someone: the Auth admin API bypasses every database rule, so refuse first. */
async function viewing(): Promise<boolean> {
  return readOnlyRefusal(await getPortalViewer()) !== null;
}

// The only service-role (Auth admin) calls in the admin area. Callers must have
// passed requireAdmin() and, for bans and resets, requireAal2().

/** ban_duration takes Go durations; "h" is the largest unit (about 100 years). */
export const BAN_FOREVER = "876000h";

/** Sets or lifts ("none") a sign-in ban. Never throws; false means it failed. */
export async function setBan(userId: string, banDuration: string): Promise<boolean> {
  try {
    if (await viewing()) return false;
    const { error } = await createPortalAdminClient().auth.admin.updateUserById(userId, { ban_duration: banDuration });
    if (error) logFailure("auth ban", error);
    return !error;
  } catch (err) {
    logFailure("auth ban", err);
    return false;
  }
}

/** True when Auth reports a ban that hasn't run out. Null when Auth can't be read (callers refuse). */
export async function isBanned(userId: string, nowMs: number): Promise<boolean | null> {
  try {
    if (await viewing()) return null;
    const { data, error } = await createPortalAdminClient().auth.admin.getUserById(userId);
    if (error || !data?.user) {
      logFailure("auth user read", error);
      return null;
    }
    const until = data.user.banned_until ? Date.parse(data.user.banned_until) : Number.NaN;
    return Number.isFinite(until) && until > nowMs;
  } catch (err) {
    logFailure("auth user read", err);
    return null;
  }
}

/** Deletes every two-step factor on the account. Null when the factors can't be listed. */
export async function deleteAllFactors(userId: string): Promise<{ deleted: number; failed: number } | null> {
  try {
    if (await viewing()) return null;
    const admin = createPortalAdminClient();
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
    if (error) {
      logFailure("factor list", error);
      return null;
    }
    let deleted = 0;
    let failed = 0;
    for (const factor of data?.factors ?? []) {
      const res = await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
      if (res.error) {
        logFailure("factor delete", res.error);
        failed += 1;
      } else {
        deleted += 1;
      }
    }
    return { deleted, failed };
  } catch (err) {
    logFailure("two-step reset", err);
    return null;
  }
}
