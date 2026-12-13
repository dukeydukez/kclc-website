"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "../auth/schema";
import type { ChurchRole, TablesUpdate } from "../database.types";
import { portalEnv } from "../env";
import { sendPortalEmail } from "../email/send";
import { approvedEmail, declinedEmail, type PortalEmail } from "../email/templates";
import { createPortalAdminClient } from "../supabase/admin";
import {
  type AdminSession,
  GENERIC,
  NOT_ADMIN,
  NOT_FOUND,
  type TargetProfile,
  contactEmail,
  countApprovedAdmins,
  logAdminAction,
  logFailure,
  readTarget,
  requireAdmin,
} from "./guard";
import {
  type ApproveInput,
  MFA_ROLES,
  approveSchema,
  canRemoveAdmin,
  churchRoleSchema,
  defaultMfaRequiredFrom,
  mfaDateSchema,
  profileIdSchema,
} from "./schema";

// Auth's ban_duration takes Go durations; "h" is the largest unit (about 100 years).
const BAN_FOREVER = "876000h";
const STALE = "That person's details just changed. Refresh the page and try again.";
const LAST_ADMIN = "You're the last admin. Make someone else an admin first.";

const fail = (error: string): ActionResult => ({ ok: false, error });
const done = (message: string): ActionResult => {
  revalidatePath("/portal/admin", "layout");
  return { ok: true, message };
};

type Ctx = { session: AdminSession; target: TargetProfile };

/** Validates the id, checks the caller is an admin, then loads the target. */
async function begin(profileId: string, opts: { notSelf?: string } = {}): Promise<Ctx | ActionResult> {
  const id = profileIdSchema.safeParse(profileId);
  if (!id.success) return fail(NOT_FOUND);
  const session = await requireAdmin();
  if (!session) return fail(NOT_ADMIN);
  if (opts.notSelf && id.data === session.uid) return fail(opts.notSelf);
  const target = await readTarget(session, id.data);
  return target ? { session, target } : fail(NOT_FOUND);
}

const isResult = (v: Ctx | ActionResult): v is ActionResult => "ok" in v;

/** True when removing this person's admin access is allowed right now. */
async function adminRemovalAllowed({ session, target }: Ctx): Promise<ActionResult | null> {
  if (target.church_role !== "admin" || target.status !== "approved") return null;
  const count = await countApprovedAdmins(session);
  if (count === null) return fail(GENERIC);
  return canRemoveAdmin(count, target.id === session.uid) ? null : fail(LAST_ADMIN);
}

/** Updates the target's row only if its status hasn't moved since we read it. */
async function updateProfile(ctx: Ctx, patch: TablesUpdate<"profiles">): Promise<ActionResult | null> {
  const { data, error } = await ctx.session.supabase
    .from("profiles")
    .update(patch)
    .eq("id", ctx.target.id)
    .eq("status", ctx.target.status)
    .select("id");
  if (error) {
    logFailure("profile update", error);
    return fail(GENERIC);
  }
  return data && data.length > 0 ? null : fail(STALE);
}

/** Sends a status email. Never throws; false means it didn't go. */
async function notify(ctx: Ctx, build: (siteUrl: string) => PortalEmail): Promise<boolean> {
  try {
    const to = await contactEmail(ctx.session, ctx.target.id);
    if (!to) return false;
    return await sendPortalEmail({ ...build(portalEnv().siteUrl), to });
  } catch (err) {
    logFailure("status email", err);
    return false;
  }
}

async function setBan(userId: string, banDuration: string): Promise<boolean> {
  try {
    const { error } = await createPortalAdminClient().auth.admin.updateUserById(userId, { ban_duration: banDuration });
    if (error) logFailure("auth ban", error);
    return !error;
  } catch (err) {
    logFailure("auth ban", err);
    return false;
  }
}

export async function approvePerson(input: ApproveInput): Promise<ActionResult> {
  const parsed = approveSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? GENERIC);
  const { profileId, churchRole, memberships } = parsed.data;

  const ctx = await begin(profileId);
  if (isResult(ctx)) return ctx;
  if (ctx.target.status !== "pending" && ctx.target.status !== "declined") {
    return fail("This person isn't waiting for approval.");
  }

  // Memberships first: a pending person can't read them, and a failed approval leaves nothing visible.
  if (memberships.length > 0) {
    const { error } = await ctx.session.supabase.from("ministry_members").upsert(
      memberships.map((m) => ({ ministry_id: m.ministryId, profile_id: profileId, role: m.role })),
      { onConflict: "ministry_id,profile_id" },
    );
    if (error) {
      logFailure("membership add", error);
      return fail(GENERIC);
    }
  }

  const needsDate = (MFA_ROLES as readonly ChurchRole[]).includes(churchRole) && !ctx.target.mfa_required_from;
  const refused = await updateProfile(ctx, {
    status: "approved",
    church_role: churchRole,
    ...(needsDate ? { mfa_required_from: defaultMfaRequiredFrom(Date.now()) } : {}),
  });
  if (refused) return refused;

  const sent = await notify(ctx, (site) => approvedEmail(ctx.target.full_name, site));
  await logAdminAction(ctx.session, "email.approved", profileId, { sent });
  return done(
    sent
      ? `${ctx.target.full_name} is approved and has been emailed.`
      : `${ctx.target.full_name} is approved, but the email didn't send. Let them know directly.`,
  );
}

export async function declinePerson(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId, { notSelf: "You can't decline your own account." });
  if (isResult(ctx)) return ctx;
  if (ctx.target.status === "declined") return fail("This person is already declined.");
  const guard = await adminRemovalAllowed(ctx);
  if (guard) return guard;

  const wasPending = ctx.target.status === "pending";
  const refused = await updateProfile(ctx, { status: "declined" });
  if (refused) return refused;
  if (!wasPending) return done(`${ctx.target.full_name} is declined.`);

  const sent = await notify(ctx, () => declinedEmail(ctx.target.full_name));
  await logAdminAction(ctx.session, "email.declined", ctx.target.id, { sent });
  return done(
    sent
      ? `${ctx.target.full_name} is declined and has been emailed.`
      : `${ctx.target.full_name} is declined, but the email didn't send.`,
  );
}

export async function suspendPerson(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId, { notSelf: "You can't suspend your own account." });
  if (isResult(ctx)) return ctx;
  const guard = await adminRemovalAllowed(ctx);
  if (guard) return guard;

  // Already suspended: skip the status change and retry the sign-in block.
  if (ctx.target.status !== "suspended") {
    const refused = await updateProfile(ctx, { status: "suspended" });
    if (refused) return refused;
  }

  const banned = await setBan(ctx.target.id, BAN_FOREVER);
  await logAdminAction(ctx.session, "auth.ban", ctx.target.id, { ok: banned });
  if (!banned) {
    revalidatePath("/portal/admin", "layout");
    return fail(
      `${ctx.target.full_name} is suspended and can't see portal content, but we couldn't block their sign-in. Select Suspend again to retry.`,
    );
  }
  return done(`${ctx.target.full_name} is suspended and can't sign in.`);
}

export async function reinstatePerson(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId);
  if (isResult(ctx)) return ctx;
  if (ctx.target.status !== "suspended") return fail("Only a suspended person can be reinstated.");

  const unbanned = await setBan(ctx.target.id, "none");
  await logAdminAction(ctx.session, "auth.unban", ctx.target.id, { ok: unbanned });
  if (!unbanned) return fail(`We couldn't lift ${ctx.target.full_name}'s sign-in block. They're still suspended.`);

  const refused = await updateProfile(ctx, { status: "approved" });
  if (refused) return refused;
  return done(`${ctx.target.full_name} is reinstated.`);
}

export async function setChurchRole(profileId: string, role: ChurchRole): Promise<ActionResult> {
  const parsedRole = churchRoleSchema.safeParse(role);
  if (!parsedRole.success) return fail("Choose a church role.");
  if (!profileIdSchema.safeParse(profileId).success) return fail(NOT_FOUND);

  const ctx = await begin(profileId);
  if (isResult(ctx)) return ctx;
  if (ctx.target.church_role === parsedRole.data) return done("No change.");
  if (parsedRole.data !== "admin") {
    const guard = await adminRemovalAllowed(ctx);
    if (guard) return guard;
  }

  const needsDate = (MFA_ROLES as readonly ChurchRole[]).includes(parsedRole.data) && !ctx.target.mfa_required_from;
  const refused = await updateProfile(ctx, {
    church_role: parsedRole.data,
    ...(needsDate ? { mfa_required_from: defaultMfaRequiredFrom(Date.now()) } : {}),
  });
  if (refused) return refused;
  return done(`${ctx.target.full_name}'s role is saved.`);
}

export async function setMfaRequiredFrom(profileId: string, date: string | null): Promise<ActionResult> {
  const parsedDate = mfaDateSchema.safeParse(date);
  if (!parsedDate.success) return fail(parsedDate.error.issues[0]?.message ?? "Use a real date.");
  if (!profileIdSchema.safeParse(profileId).success) return fail(NOT_FOUND);

  const ctx = await begin(profileId);
  if (isResult(ctx)) return ctx;
  const refused = await updateProfile(ctx, { mfa_required_from: parsedDate.data });
  if (refused) return refused;
  return done(parsedDate.data ? "Two-step sign-in date saved." : "Two-step sign-in date cleared.");
}

export async function resetTwoFactor(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId, { notSelf: "You can't reset your own two-step sign-in. Ask another admin." });
  if (isResult(ctx)) return ctx;

  let deleted = 0;
  let failed = 0;
  try {
    const admin = createPortalAdminClient();
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: ctx.target.id });
    if (error) {
      logFailure("factor list", error);
      return fail(GENERIC);
    }
    for (const factor of data?.factors ?? []) {
      const res = await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId: ctx.target.id });
      if (res.error) {
        logFailure("factor delete", res.error);
        failed += 1;
      } else {
        deleted += 1;
      }
    }
  } catch (err) {
    logFailure("two-step reset", err);
    return fail(GENERIC);
  }

  await logAdminAction(ctx.session, "auth.mfa_reset", ctx.target.id, { deleted, failed });
  if (failed > 0) return fail(`We removed ${deleted} of ${deleted + failed} sign-in apps. Try the reset again.`);
  return done(`${ctx.target.full_name}'s two-step sign-in is reset. They'll set it up again at their next sign-in.`);
}
