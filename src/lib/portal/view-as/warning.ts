// The banner's warning line: what would stop the person being viewed in real
// life. Pure. Runs the same rules the proxy applies to a real session, against
// the target's facts, so the two never drift apart.
import { formatDay } from "@/components/portal/admin/format";
import { decidePortalAccess } from "../access";
import type { AccountStatus, ChurchRole } from "../database.aliases";

export type TargetFacts = {
  status?: AccountStatus;
  churchRole?: ChurchRole;
  mfaRequiredFrom: string | null;
  detailsAnswered: boolean;
  sensitiveMember: boolean;
  mfaEnrolled: boolean;
};

// Roles a due date forces into two-step; mirrors access.ts and portal.mfa_satisfied().
const DATE_ROLES: readonly ChurchRole[] = ["super_admin", "admin", "leadership"];

/** "this person" -> "This person": every line starts with the name. */
function capitalized(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function twoStepWhy(t: TargetFacts, today: string): string {
  const day = t.mfaRequiredFrom?.slice(0, 10) ?? null;
  if (day && day <= today && t.churchRole && DATE_ROLES.includes(t.churchRole)) return `required since ${formatDay(day)}`;
  if (t.sensitiveMember) return "required for a sensitive folder";
  return "required now";
}

/**
 * Null when nothing would stop them. An enrolled factor counts as verified: the
 * person can always verify at sign-in, so only setup is a block.
 */
export function targetBlockWarning(t: TargetFacts, firstName: string, today: string): string | null {
  const decision = decidePortalAccess({
    path: "/portal",
    signedIn: true,
    today,
    nowMs: 0,
    status: t.status,
    churchRole: t.churchRole,
    mfaRequiredFrom: t.mfaRequiredFrom,
    detailsAnswered: t.detailsAnswered,
    sensitiveMember: t.sensitiveMember,
    aal: t.mfaEnrolled ? { current: "aal2", next: "aal2" } : { current: "aal1", next: "aal1" },
  });
  if (decision.kind === "allow") return null;
  const who = capitalized(firstName);
  switch (decision.reason) {
    case "mfa_setup":
      return `${who} can’t get in yet: two-step setup not done (${twoStepWhy(t, today)}).`;
    case "details_required":
      return `${who} can’t get in yet: About you not answered.`;
    case "pending":
      return `${who} can’t get in yet: account waiting for approval.`;
    case "blocked":
      return `${who} can’t get in: account ${t.status === "declined" ? "declined" : "suspended"}.`;
    default:
      return null;
  }
}
