"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import type { ChurchRole, TablesUpdate } from "../database.aliases";
import { portalEnv } from "../env";
import { sendPortalEmail } from "../email/send";
import { approvedEmail, declinedEmail, type PortalEmail } from "../email/templates";
import { BAN_FOREVER, deleteAllFactors, isBanned, setBan } from "./auth-admin";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import {
  type AdminSession,
  GENERIC,
  NEEDS_AAL2,
  NOT_ADMIN,
  NOT_SUPER_ADMIN,
  NOT_FOUND,
  type TargetProfile,
  contactEmail,
  countApprovedSuperAdmins,
  logAdminAction,
  logFailure,
  readTarget,
  requireAal2,
  requireAdmin,
  requireSuperAdmin,
} from "./guard";
import {
  type ApproveInput,
  MFA_ROLES,
  PENDING_NO_RESET,
  approveSchema,
  canRemoveAdmin,
  churchRoleSchema,
  mfaDateChangeError,
  mfaDateSchema,
  profileIdSchema,
  promotionMfaDate,
} from "./schema";

const STALE = "That person’s details just changed. Refresh the page and try again.";
const LAST_ADMIN = "You’re the last super admin. Make someone else a super admin first.";
const MFA_FORWARD_ONLY = "Two-step sign-in dates can only be brought forward for super admins, admins and leadership.";
const BLOCKED = "This person’s sign-in is still blocked from an earlier suspension. Ask the portal developer to lift it before approving them.";

const fail = (error: string): ActionResult => ({ ok: false, error });
const done = (message: string): ActionResult => {
  revalidatePath("/portal/admin", "layout");
  return { ok: true, message };
};

type Ctx = { session: AdminSession; target: TargetProfile };
type BeginOpts = { notSelf?: string; aal2?: boolean };

/**
 * Refuses while viewing as someone (several of these writes use the service-role
 * client, which the database can't refuse), then validates the id, checks the
 * caller is a super admin (and at aal2 when asked) and loads the target.
 */
async function begin(profileId: string, opts: BeginOpts = {}): Promise<Ctx | ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const id = profileIdSchema.safeParse(profileId);
  if (!id.success) return fail(NOT_FOUND);
  const session = await requireSuperAdmin();
  if (!session) return fail(NOT_SUPER_ADMIN);
  if (opts.notSelf && id.data === session.realUid) return fail(opts.notSelf);
  if (opts.aal2 && !(await requireAal2(session))) return fail(NEEDS_AAL2);
  const target = await readTarget(session, id.data);
  return target ? { session, target } : fail(NOT_FOUND);
}

const isResult = (v: Ctx | ActionResult): v is ActionResult => "ok" in v;
const isMfaRole = (role: ChurchRole) => (MFA_ROLES as readonly ChurchRole[]).includes(role);

/** Null when removing this person's super admin access is allowed right now. The database guard backs this up. */
async function adminRemovalAllowed({ session, target }: Ctx): Promise<ActionResult | null> {
  if (target.church_role !== "super_admin" || target.status !== "approved") return null;
  const count = await countApprovedSuperAdmins(session);
  if (count === null) return fail(GENERIC);
  return canRemoveAdmin(count, target.id === session.realUid) ? null : fail(LAST_ADMIN);
}

/** The two-step date change that goes with becoming super admin, admin or leadership, if any. */
function promotionPatch(target: TargetProfile, role: ChurchRole): TablesUpdate<"profiles"> {
  if (!isMfaRole(role)) return {};
  const date = promotionMfaDate(target.mfa_required_from, Date.now());
  return date === target.mfa_required_from ? {} : { mfa_required_from: date };
}

/** Updates the target's row only if its status hasn't moved since we read it. */
async function updateProfile(ctx: Ctx, patch: TablesUpdate<"profiles">): Promise<ActionResult | null> {
  const { data, error } = await ctx.session.supabase
    .from("profiles")
    .update(patch)
    .eq("id", ctx.target.id)
    .eq("status", ctx.target.status)
    .select("id");
  // 23514 from portal.guard_last_admin: the database refused to leave zero super admins.
  if (error?.code === "23514") return fail(LAST_ADMIN);
  // 22023 from portal.guard_mfa_date: a two-step date moved later or cleared for admin or leadership.
  if (error?.code === "22023") return fail(MFA_FORWARD_ONLY);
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

export async function approvePerson(input: ApproveInput): Promise<ActionResult> {
  const parsed = approveSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? GENERIC);
  const { profileId, churchRole, memberships } = parsed.data;

  // Granting super admin, admin or leadership needs the super admin's own session at aal2.
  const ctx = await begin(profileId, { aal2: isMfaRole(churchRole) });
  if (isResult(ctx)) return ctx;
  if (ctx.target.status !== "pending" && ctx.target.status !== "declined") {
    return fail("This person isn’t waiting for approval.");
  }
  // A declined person may still carry an Auth ban; approving them must not leave them locked out unknowingly.
  if (ctx.target.status === "declined") {
    const banned = await isBanned(ctx.target.id, Date.now());
    if (banned === null) return fail(GENERIC);
    if (banned) return fail(BLOCKED);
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

  const refused = await updateProfile(ctx, {
    status: "approved",
    church_role: churchRole,
    ...promotionPatch(ctx.target, churchRole),
  });
  if (refused) return refused;

  const sent = await notify(ctx, (site) => approvedEmail(ctx.target.full_name, site));
  await logAdminAction(ctx.session, "email.approved", profileId, { sent });
  return done(
    sent
      ? `${ctx.target.full_name} is approved and has been emailed.`
      : `${ctx.target.full_name} is approved, but the email didn’t send. Let them know directly.`,
  );
}

export async function declinePerson(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId, { notSelf: "You can’t decline your own account." });
  if (isResult(ctx)) return ctx;
  if (ctx.target.status !== "pending" && ctx.target.status !== "approved") {
    return fail("Only someone waiting or approved can be declined.");
  }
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
      : `${ctx.target.full_name} is declined, but the email didn’t send.`,
  );
}

export async function suspendPerson(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId, { notSelf: "You can’t suspend your own account.", aal2: true });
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
      `${ctx.target.full_name} is suspended and can’t see portal content, but we couldn’t block their sign-in. Select Suspend again to retry.`,
    );
  }
  return done(`${ctx.target.full_name} is suspended and can’t sign in.`);
}

export async function reinstatePerson(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId, { aal2: true });
  if (isResult(ctx)) return ctx;
  if (ctx.target.status !== "suspended") return fail("Only a suspended person can be reinstated.");
  if (!ctx.target.approved_at) return fail("This person was never approved. Review them from the approval queue instead.");

  const unbanned = await setBan(ctx.target.id, "none");
  await logAdminAction(ctx.session, "auth.unban", ctx.target.id, { ok: unbanned });
  if (!unbanned) return fail(`We couldn’t lift ${ctx.target.full_name}’s sign-in block. They’re still suspended.`);

  const refused = await updateProfile(ctx, { status: "approved" });
  if (refused) return refused;
  return done(`${ctx.target.full_name} is reinstated. Add them back to their ministries from People.`);
}

export async function setChurchRole(profileId: string, role: ChurchRole): Promise<ActionResult> {
  const parsedRole = churchRoleSchema.safeParse(role);
  if (!parsedRole.success) return fail("Choose a church role.");

  const ctx = await begin(profileId, { aal2: isMfaRole(parsedRole.data) });
  if (isResult(ctx)) return ctx;
  if (ctx.target.church_role === parsedRole.data) return done("No change.");
  if (parsedRole.data !== "super_admin") {
    const guard = await adminRemovalAllowed(ctx);
    if (guard) return guard;
  }

  const refused = await updateProfile(ctx, {
    church_role: parsedRole.data,
    ...promotionPatch(ctx.target, parsedRole.data),
  });
  if (refused) return refused;
  return done(`${ctx.target.full_name}’s role is saved.`);
}

export async function setMfaRequiredFrom(profileId: string, date: string | null): Promise<ActionResult> {
  const parsedDate = mfaDateSchema.safeParse(date);
  if (!parsedDate.success) return fail(parsedDate.error.issues[0]?.message ?? "Use a real date.");

  const ctx = await begin(profileId, { notSelf: "You can’t change your own two-step date. Ask another super admin." });
  if (isResult(ctx)) return ctx;
  const refusal = mfaDateChangeError(ctx.target.church_role, ctx.target.mfa_required_from, parsedDate.data, Date.now());
  if (refusal) return fail(refusal);

  const refused = await updateProfile(ctx, { mfa_required_from: parsedDate.data });
  if (refused) return refused;
  return done(parsedDate.data ? "Two-step sign-in date saved." : "Two-step sign-in date cleared.");
}

export async function resetTwoFactor(profileId: string): Promise<ActionResult> {
  const ctx = await begin(profileId, {
    notSelf: "You can’t reset your own two-step sign-in. Ask another super admin.",
    aal2: true,
  });
  if (isResult(ctx)) return ctx;
  if (ctx.target.status === "pending") return fail(PENDING_NO_RESET);

  const outcome = await deleteAllFactors(ctx.target.id);
  if (!outcome) return fail(GENERIC);
  const { deleted, failed } = outcome;
  await logAdminAction(ctx.session, "auth.mfa_reset", ctx.target.id, { deleted, failed });
  if (failed > 0) return fail(`We removed ${deleted} of ${deleted + failed} sign-in apps. Try the reset again.`);
  return done(`${ctx.target.full_name}’s two-step sign-in is reset. They’ll set it up again at their next sign-in.`);
}

const NOT_APPROVER_ROLE = "Only approved leadership and admins can approve plans.";
const OWN_APPROVAL = "Only a super admin can change their own plan approval. Ask a super admin.";

/**
 * A plan switch, as the admin's own session at aal2: the RPC checks
 * can_administer() and session_aal2() again and writes the audit row.
 * 22023 means the target can't take the switch (unknown, or not leadership);
 * 42501 after the gates passed means the RPC refused it: refusedCopy names why
 * when it can, else the generic line.
 */
async function planSwitch(
  where: string,
  call: (session: AdminSession) => PromiseLike<{ error: { code?: string } | null }>,
  invalidCopy: string,
  message: string,
  refusedCopy?: (session: AdminSession) => string | null,
): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const session = await requireAdmin();
  if (!session) return fail(NOT_ADMIN);
  if (!(await requireAal2(session))) return fail(NEEDS_AAL2);
  try {
    const { error } = await call(session);
    if (error) {
      logFailure(where, error);
      const refused = error.code === "42501" && refusedCopy ? refusedCopy(session) : null;
      if (refused) return fail(refused);
      return fail(error.code === "22023" ? invalidCopy : GENERIC);
    }
  } catch (err) {
    logFailure(where, err);
    return fail(GENERIC);
  }
  revalidatePath("/portal/plans", "layout");
  return done(message);
}

/** "Can approve plans": on only for approved leadership, admins and super admins. */
export async function setPlanApprover(profileId: string, on: boolean): Promise<ActionResult> {
  const id = profileIdSchema.safeParse(profileId);
  if (!id.success || typeof on !== "boolean") return fail(NOT_FOUND);
  return planSwitch(
    "plan approver",
    (s) => s.supabase.schema("portal").rpc("set_plan_approver", { p_profile: id.data, p_on: on }),
    NOT_APPROVER_ROLE,
    on ? "They can now approve plans." : "They can no longer approve plans.",
    (s) => (id.data === s.realUid ? OWN_APPROVAL : null),
  );
}

const NO_MINISTRY = "We couldn’t find that ministry.";

/** "Writes a 2027 plan" on a ministry. */
export async function setMinistryWritesPlan(ministryId: string, on: boolean): Promise<ActionResult> {
  const id = z.uuid().safeParse(ministryId);
  if (!id.success || typeof on !== "boolean") return fail(NO_MINISTRY);
  return planSwitch(
    "ministry writes plan",
    (s) => s.supabase.schema("portal").rpc("set_ministry_writes_plan", { p_ministry: id.data, p_on: on }),
    NO_MINISTRY,
    on ? "This ministry now writes a 2027 plan." : "This ministry no longer writes a 2027 plan.",
  );
}

/**
 * Clears a person's preferred name, as the super admin's own session. The RPC
 * checks can_manage_people() again and writes the audit row. 22023 means no
 * such person. Database text never reaches the screen.
 */
export async function clearPreferredName(profileId: string): Promise<ActionResult> {
  const id = profileIdSchema.safeParse(profileId);
  if (!id.success) return fail(NOT_FOUND);
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const session = await requireSuperAdmin();
  if (!session) return fail(NOT_SUPER_ADMIN);
  try {
    const { error } = await session.supabase.schema("portal").rpc("admin_clear_preferred_name", { p_profile: id.data });
    if (error) {
      logFailure("clear preferred name", error);
      return fail(error.code === "22023" ? NOT_FOUND : GENERIC);
    }
  } catch (err) {
    logFailure("clear preferred name", err);
    return fail(GENERIC);
  }
  revalidatePath(`/portal/admin/people/${id.data}`);
  return done("Preferred name cleared. They’ll be greeted by their first name.");
}
