"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BAN_FOREVER, setBan } from "./auth-admin";
import { GENERIC, NEEDS_AAL2, NOT_ADMIN, NOT_FOUND, logAdminAction, logFailure, requireAal2, requireAdmin } from "./guard";
import { type OffboardSummary, parseOffboardSummary } from "./offboard-checklist";
import { profileIdSchema } from "./schema";

export type OffboardResult =
  | {
      ok: true;
      summary: OffboardSummary;
      banned: boolean;
      /** True when a feed was revoked, false when there was none, null when the revoke failed. */
      feedRevoked: boolean | null;
    }
  | { ok: false; error: string };

export type RetryBanResult = { ok: true; banned: boolean; feedRevoked: boolean | null } | { ok: false; error: string };

const inputSchema = z.object({ profileId: profileIdSchema, successorId: profileIdSchema.nullable() });

// Error codes raised by portal.offboard_person and the triggers it fires.
const DB_ERRORS: Record<string, string> = {
  "22023": NOT_FOUND,
  "42501": "Only an admin with two-step sign-in can offboard someone, and never their own account.",
  "23514": "You’re the last admin. Make someone else an admin first.",
};

const fail = (error: string) => ({ ok: false as const, error });
const NOT_OFFBOARDED = "Only someone already offboarded can have their sign-in block retried.";

/** Turns off their calendar feed. Never throws; see OffboardResult.feedRevoked. */
async function revokeFeed(session: NonNullable<Awaited<ReturnType<typeof requireAdmin>>>, profileId: string) {
  try {
    const { data, error } = await session.supabase
      .schema("portal")
      .rpc("revoke_calendar_feed", { p_profile: profileId });
    if (error) {
      logFailure("calendar feed revoke", error);
      return null;
    }
    return data === true;
  } catch (err) {
    logFailure("calendar feed revoke", err);
    return null;
  }
}

/**
 * Offboards someone in one step: portal.offboard_person (suspend, remove
 * memberships, hand over later events, one audit row), then the permanent
 * sign-in ban, then their calendar feed. Admin and aal2 are checked here and
 * again in SQL. Nothing changes if a check or the RPC fails; a ban or feed
 * failure after the RPC still returns ok, and running it again is safe.
 */
export async function offboardPerson(input: { profileId: string; successorId: string | null }): Promise<OffboardResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return fail(NOT_FOUND);
  const { profileId, successorId } = parsed.data;

  const session = await requireAdmin();
  if (!session) return fail(NOT_ADMIN);
  if (profileId === session.uid) return fail("You can’t offboard yourself.");
  if (successorId === profileId) return fail("Choose someone else to take over their events.");
  if (!(await requireAal2(session))) return fail(NEEDS_AAL2);

  const { data, error } = await session.supabase
    .schema("portal")
    .rpc("offboard_person", { p_profile: profileId, p_successor: successorId ?? undefined });
  if (error) {
    const known = error.code ? DB_ERRORS[error.code] : undefined;
    if (!known) logFailure("offboard", error);
    return fail(known ?? GENERIC);
  }

  const banned = await setBan(profileId, BAN_FOREVER);
  await logAdminAction(session, "auth.ban", profileId, { ok: banned });
  const feedRevoked = await revokeFeed(session, profileId);
  revalidatePath("/portal/admin", "layout");

  const summary = parseOffboardSummary(data);
  if (!summary) {
    logFailure("offboard summary", new Error("unexpected detail shape"));
    return fail("The offboarding ran, but we couldn’t read its summary. Refresh the page to see the checklist.");
  }
  return { ok: true, summary, banned, feedRevoked };
}

/**
 * Retries only the sign-in block (and the calendar feed) for someone already
 * offboarded. Never runs portal.offboard_person again, so the handover
 * checklist keeps the first run's lists.
 */
export async function retryOffboardBan(profileId: string): Promise<RetryBanResult> {
  const id = profileIdSchema.safeParse(profileId);
  if (!id.success) return fail(NOT_FOUND);

  const session = await requireAdmin();
  if (!session) return fail(NOT_ADMIN);
  if (id.data === session.uid) return fail("You can’t offboard yourself.");
  if (!(await requireAal2(session))) return fail(NEEDS_AAL2);

  const [person, offboarded] = await Promise.all([
    session.supabase.from("profiles").select("status").eq("id", id.data).maybeSingle(),
    session.supabase
      .from("audit_log")
      .select("id")
      .eq("action", "profile.offboard")
      .eq("target_id", id.data)
      .limit(1)
      .maybeSingle(),
  ]);
  if (person.error || offboarded.error) {
    logFailure("retry ban read", person.error ?? offboarded.error);
    return fail(GENERIC);
  }
  if (!person.data) return fail(NOT_FOUND);
  if (person.data.status !== "suspended" || !offboarded.data) return fail(NOT_OFFBOARDED);

  const banned = await setBan(id.data, BAN_FOREVER);
  await logAdminAction(session, "auth.ban", id.data, { ok: banned });
  const feedRevoked = await revokeFeed(session, id.data);
  revalidatePath("/portal/admin", "layout");
  return { ok: true, banned, feedRevoked };
}
