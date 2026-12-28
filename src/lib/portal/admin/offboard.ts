"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BAN_FOREVER, setBan } from "./auth-admin";
import { type AdminSession, GENERIC, NEEDS_AAL2, NOT_FOUND, NOT_SUPER_ADMIN, logAdminAction, logFailure, requireAal2, requireSuperAdmin } from "./guard";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { type OffboardSummary, parseOffboardSummary } from "./offboard-checklist";
import { PENDING_NO_OFFBOARD, PENDING_OFFBOARD_DB_MESSAGE, profileIdSchema } from "./schema";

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
  "42501": "Only a super admin with two-step sign-in can offboard someone, and never their own account.",
  "23514": "You’re the last super admin. Make someone else a super admin first.",
};

const fail = (error: string) => ({ ok: false as const, error });
const NOT_OFFBOARDED = "Only someone already offboarded can have their sign-in block retried.";
const ALREADY_OFFBOARDED = "They’re already offboarded. If their sign-in is still open, use the retry on their checklist.";

/** Their status and whether an offboard audit row exists. Null when either read fails (logged). */
async function offboardState(session: AdminSession, profileId: string): Promise<{ status: string | null; offboarded: boolean } | null> {
  const [person, offboarded] = await Promise.all([
    session.supabase.from("profiles").select("status").eq("id", profileId).maybeSingle(),
    session.supabase
      .from("audit_log")
      .select("id")
      .eq("action", "profile.offboard")
      .eq("target_id", profileId)
      .limit(1)
      .maybeSingle(),
  ]);
  if (person.error || offboarded.error) {
    logFailure("offboard state read", person.error ?? offboarded.error);
    return null;
  }
  return { status: person.data?.status ?? null, offboarded: Boolean(offboarded.data) };
}

/** Turns off their calendar feed. Never throws; see OffboardResult.feedRevoked. */
async function revokeFeed(session: AdminSession, profileId: string) {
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
 * sign-in ban, then their calendar feed. Super admin and aal2 are checked here and
 * again in SQL. Nothing changes if a check or the RPC fails; a ban or feed
 * failure after the RPC still returns ok, and running it again is safe.
 */
export async function offboardPerson(input: { profileId: string; successorId: string | null }): Promise<OffboardResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return fail(NOT_FOUND);
  const { profileId, successorId } = parsed.data;

  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return fail(readOnly.error);
  const session = await requireSuperAdmin();
  if (!session) return fail(NOT_SUPER_ADMIN);
  if (profileId === session.realUid) return fail("You can’t offboard yourself.");
  if (successorId === profileId) return fail("Choose someone else to take over their events.");
  if (!(await requireAal2(session))) return fail(NEEDS_AAL2);

  // A second run would move nothing and write a second audit row; the
  // checklist's retry (retryOffboardBan) is the way to finish a first run.
  const state = await offboardState(session, profileId);
  if (!state) return fail(GENERIC);
  if (state.status === "suspended" && state.offboarded) return fail(ALREADY_OFFBOARDED);
  if (state.status === "pending") return fail(PENDING_NO_OFFBOARD);

  const { data, error } = await session.supabase
    .schema("portal")
    .rpc("offboard_person", { p_profile: profileId, p_successor: successorId ?? undefined });
  if (error) {
    // The pending refusal shares 42501 with the admin check, so it's matched by message first.
    const pending = error.code === "42501" && error.message === PENDING_OFFBOARD_DB_MESSAGE;
    const known = pending ? PENDING_NO_OFFBOARD : error.code ? DB_ERRORS[error.code] : undefined;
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

  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return fail(readOnly.error);
  const session = await requireSuperAdmin();
  if (!session) return fail(NOT_SUPER_ADMIN);
  if (id.data === session.realUid) return fail("You can’t offboard yourself.");
  if (!(await requireAal2(session))) return fail(NEEDS_AAL2);

  const state = await offboardState(session, id.data);
  if (!state) return fail(GENERIC);
  if (state.status === null) return fail(NOT_FOUND);
  if (state.status !== "suspended" || !state.offboarded) return fail(NOT_OFFBOARDED);

  const banned = await setBan(id.data, BAN_FOREVER);
  await logAdminAction(session, "auth.ban", id.data, { ok: banned });
  const feedRevoked = await revokeFeed(session, id.data);
  revalidatePath("/portal/admin", "layout");
  return { ok: true, banned, feedRevoked };
}
