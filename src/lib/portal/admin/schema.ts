import { z } from "zod";
import { torontoDate } from "../access";

/** Planning Center's notice period before two-factor becomes required. */
export const MFA_NOTICE_DAYS = 7;
export const MFA_ROLES = ["super_admin", "admin", "leadership"] as const;

/** Pending applicants are declined on Approvals, never reset or offboarded; the server refuses both. */
export const PENDING_NO_RESET = "Someone waiting for approval has no two-step sign-in to reset. Approve or decline them first.";
export const PENDING_NO_OFFBOARD = "Someone waiting for approval can’t be offboarded. Decline them on Approvals instead.";
/**
 * The exact text portal.offboard_person raises (42501) for a pending applicant, from migration
 * 20261215001300. offboard.ts matches it to tell this refusal from the generic 42501, and the
 * pglite test pins it, so a change to either side fails a test.
 */
export const PENDING_OFFBOARD_DB_MESSAGE = "pending applicants cannot be offboarded";

const uuid = z.uuid("Choose a valid record.");

/**
 * The roles an admin can grant. `member` is retired: the portal is for approved staff only,
 * never volunteers or congregation members. The database enum keeps the value (Postgres can't
 * drop it) but a check constraint refuses it (migration 20261222000300).
 */
export const churchRoleSchema = z.enum(["super_admin", "admin", "leadership", "staff"], {
  error: "Choose a church role.",
});
export const ministryRoleSchema = z.enum(["lead", "team"], { error: "Choose lead or team." });
export const profileIdSchema = uuid;

/** A real calendar day as YYYY-MM-DD (rejects February 30). */
export const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-31.")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Use a real date.");

export const mfaDateSchema = isoDay.nullable();

const membershipSchema = z.object({ ministryId: uuid, role: ministryRoleSchema });

/** One membership per ministry; if a ministry is chosen twice, lead wins. */
function dedupeMemberships(list: { ministryId: string; role: "lead" | "team" }[]) {
  const byMinistry = new Map<string, "lead" | "team">();
  for (const m of list) {
    const prev = byMinistry.get(m.ministryId);
    byMinistry.set(m.ministryId, prev === "lead" || m.role === "lead" ? "lead" : "team");
  }
  return [...byMinistry].map(([ministryId, role]) => ({ ministryId, role }));
}

export const approveSchema = z
  .object({
    profileId: uuid,
    churchRole: churchRoleSchema,
    memberships: z.array(membershipSchema).max(50, "Choose 50 ministries or fewer.").transform(dedupeMemberships),
  })
  .refine((v) => v.churchRole !== "staff" || v.memberships.length > 0, {
    message: "Staff need at least one ministry.",
    path: ["memberships"],
  });
export type ApproveInput = z.input<typeof approveSchema>;

/**
 * Last-super-admin guard. `adminCount` counts approved super admins, the target
 * included. Removing someone else is fine (the caller stays a super admin) as
 * long as one exists; removing yourself needs another approved super admin.
 */
export function canRemoveAdmin(adminCount: number, targetIsSelf: boolean): boolean {
  if (adminCount < 1) return false;
  return targetIsSelf ? adminCount > 1 : true;
}

/** Toronto today plus the notice period, as YYYY-MM-DD. */
export function defaultMfaRequiredFrom(nowMs: number): string {
  const today = new Date(`${torontoDate(nowMs)}T00:00:00Z`);
  today.setUTCDate(today.getUTCDate() + MFA_NOTICE_DAYS);
  return today.toISOString().slice(0, 10);
}

const isMfaRole = (role: string) => (MFA_ROLES as readonly string[]).includes(role);

const dayLabel = (day: string) =>
  new Intl.DateTimeFormat("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );

/**
 * Whether an admin may set this two-step date. Admin and leadership dates can't
 * be cleared and can only move earlier: never later than their current date or
 * Toronto today + 7, whichever is later. Staff and member dates are free.
 * Returns the refusal copy, or null when allowed. YYYY-MM-DD strings compare in order.
 */
export function mfaDateChangeError(role: string, current: string | null, next: string | null, nowMs: number): string | null {
  if (!isMfaRole(role)) return null;
  if (next === null) return "Two-step sign-in is required for super admins, admins and leadership, so their date can’t be cleared.";
  const soonest = defaultMfaRequiredFrom(nowMs);
  const latest = current && current > soonest ? current : soonest;
  return next > latest ? `Choose a date on or before ${dayLabel(latest)}.` : null;
}

/** The two-step date to keep when someone becomes admin or leadership: never later than today + 7. */
export function promotionMfaDate(current: string | null, nowMs: number): string {
  const cap = defaultMfaRequiredFrom(nowMs);
  return current && current <= cap ? current : cap;
}

export const ministrySchema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(120, "Use 120 characters or fewer."),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens, like youth-ministry.")
    .max(60, "Use 60 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(2000, "Use 2,000 characters or fewer.")
    .optional()
    .transform((v) => (v ? v : null)),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional().default(0),
});
export const ministryUpdateSchema = ministrySchema.extend({ id: uuid });

export const memberSchema = z.object({ ministryId: uuid, profileId: uuid, role: ministryRoleSchema });

export const folderSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name.").max(120, "Use 120 characters or fewer."),
    visibility: z.enum(["all", "leadership", "ministry"], { error: "Choose who can see it." }),
    ministryId: uuid.nullable(),
    sortOrder: z.coerce.number().int().min(0).max(9999).optional().default(0),
  })
  .refine((v) => v.visibility !== "ministry" || v.ministryId !== null, {
    message: "A ministry folder needs a ministry.",
    path: ["ministryId"],
  })
  .refine((v) => v.visibility !== "leadership" || v.ministryId === null, {
    message: "Leadership folders are church-wide. Leave the ministry blank.",
    path: ["ministryId"],
  });
export const folderUpdateSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1, "Enter a name.").max(120, "Use 120 characters or fewer."),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional().default(0),
});

export const keyDateSchema = z.object({
  date: isoDay,
  label: z.string().trim().min(1, "Enter a label.").max(200, "Use 200 characters or fewer."),
  isBlackout: z.boolean().optional().default(false),
});
export const keyDateUpdateSchema = keyDateSchema.extend({ id: uuid });
