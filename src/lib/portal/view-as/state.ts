import { z } from "zod";
import { Constants } from "../database.types";
import type { AccountStatus, ChurchRole } from "../database.aliases";
import { UNNAMED_PERSON, firstName } from "../names";

/** The person a Super Admin is viewing as, from portal.my_view_state(). */
export type ViewingAs = {
  id: string;
  name: string;
  firstName: string;
  role: ChurchRole;
  ministries: string[];
  expiresAt: string;
  mfaEnrolled: boolean;
};

/**
 * `real` is always the signed-in person (the admin while viewing): the proxy's
 * gates judge them, never the target. `lapsed` says why a view-as row the
 * session still holds stopped counting.
 */
export type ViewState = {
  real: {
    status: AccountStatus | undefined;
    churchRole: ChurchRole | undefined;
    mfaRequiredFrom: string | null;
    detailsAnswered: boolean;
    sensitiveMember: boolean;
  };
  viewingAs: ViewingAs | null;
  lapsed: "expired" | "access" | null;
};

const status = z.enum(Constants.public.Enums.account_status);
const role = z.enum(Constants.public.Enums.church_role);

const realSchema = z.object({
  status,
  church_role: role,
  mfa_required_from: z.string().nullish(),
  details_answered_at: z.string().nullish(),
  sensitive_member: z.boolean().nullish(),
});

const viewingSchema = z.object({
  viewing_as_id: z.uuid(),
  // profiles.full_name is `not null default ''`: a blank name is still a live view.
  viewing_as_name: z.string(),
  viewing_as_role: role,
  viewing_as_ministries: z.array(z.string()).nullish(),
  viewing_as_mfa_enrolled: z.boolean().nullish(),
  view_expires_at: z.string().min(1),
});

const lapsedSchema = z.enum(["expired", "access"]);

/** The first name shown when the stored name is blank. */
export const UNNAMED = UNNAMED_PERSON;

/**
 * True when the row names someone being viewed (viewing_as_id set) but the rest
 * of it doesn't parse. The database is then reading as that person while the app
 * can't describe them, so callers must fail closed rather than show the admin's
 * own view: getPortalViewer() returns null for such a row.
 */
export function viewRowIsBroken(row: Record<string, unknown> | null | undefined): boolean {
  if (!row || row.viewing_as_id === null || row.viewing_as_id === undefined) return false;
  return !realSchema.safeParse(row).success || !viewingSchema.safeParse(row).success;
}

const NO_ROW: ViewState["real"] = {
  status: undefined,
  churchRole: undefined,
  mfaRequiredFrom: null,
  detailsAnswered: false,
  sensitiveMember: false,
};

/**
 * One portal.my_view_state() row as app state. Pure. A missing or malformed row
 * gives an undefined status (the proxy treats that as pending) and no viewing.
 * A row that names someone being viewed but doesn't parse is caught by
 * viewRowIsBroken() first: getPortalViewer() fails closed on it.
 */
export function viewStateFrom(row: Record<string, unknown> | null | undefined): ViewState {
  if (!row) return { real: NO_ROW, viewingAs: null, lapsed: null };
  const real = realSchema.safeParse(row);
  const viewing = viewingSchema.safeParse(row);
  const lapsed = lapsedSchema.safeParse(row.view_lapsed);
  return {
    real: real.success
      ? {
          status: real.data.status,
          churchRole: real.data.church_role,
          mfaRequiredFrom: real.data.mfa_required_from ?? null,
          detailsAnswered: Boolean(real.data.details_answered_at),
          sensitiveMember: real.data.sensitive_member === true,
        }
      : NO_ROW,
    viewingAs:
      real.success && viewing.success
        ? {
            id: viewing.data.viewing_as_id,
            name: viewing.data.viewing_as_name,
            firstName: firstName(viewing.data.viewing_as_name) ?? (viewing.data.viewing_as_name.trim() || UNNAMED),
            role: viewing.data.viewing_as_role,
            ministries: [...(viewing.data.viewing_as_ministries ?? [])],
            expiresAt: viewing.data.view_expires_at,
            mfaEnrolled: viewing.data.viewing_as_mfa_enrolled === true,
          }
        : null,
    lapsed: lapsed.success ? lapsed.data : null,
  };
}

/**
 * What the shell knows about a live view: who is being viewed, and the banner's
 * warning line (what would stop them getting in for real), or null.
 */
export type ViewAsBanner = {
  id: string;
  name: string;
  firstName: string;
  role: ChurchRole;
  ministries: string[];
  expiresAt: string;
  warning: string | null;
};
