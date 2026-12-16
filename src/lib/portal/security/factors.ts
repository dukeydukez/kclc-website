// Pure helpers for the two-factor pages. No I/O: TotpSetup and TotpVerify call Supabase.

export const WRONG_CODE = "That code didn’t work. Check your app and try again.";
export const MFA_GENERIC = "We couldn’t finish two-step verification. Please try again.";

const WRONG_CODE_ERRORS = new Set(["mfa_verification_failed", "mfa_challenge_expired"]);

type FactorLike = { id: string; factor_type: string; status: string };

/** The verified TOTP factor (if any) and the unverified ones to remove before enrolling. */
export function planTotpSetup(factors: readonly FactorLike[]): { verifiedId: string | null; staleIds: string[] } {
  const totp = factors.filter((f) => f.factor_type === "totp");
  return {
    verifiedId: totp.find((f) => f.status === "verified")?.id ?? null,
    staleIds: totp.filter((f) => f.status === "unverified").map((f) => f.id),
  };
}

/** Plain copy for an MFA error. Supabase's own text is never shown. */
export function mfaErrorMessage(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? (error as { code: unknown }).code : undefined;
  return typeof code === "string" && WRONG_CODE_ERRORS.has(code) ? WRONG_CODE : MFA_GENERIC;
}

export function isSixDigitCode(value: string): boolean {
  return /^\d{6}$/.test(value);
}

type AccessLike = { status: string; church_role: string; sensitive_member: boolean };

/** Can open sensitive folders: an approved super admin, or a member of a ministry that has one. */
export function opensSensitiveFolders(access: AccessLike | null | undefined): boolean {
  if (!access || access.status !== "approved") return false;
  return access.church_role === "super_admin" || access.sensitive_member === true;
}
