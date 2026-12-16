import { z } from "zod";

export type PortalEnv = {
  supabaseUrl: string;
  publishableKey: string;
  secretKey?: string;
  emailFrom: string;
  resendKey?: string;
  siteUrl: string;
};

export type PortalPublicEnv = Pick<PortalEnv, "supabaseUrl" | "publishableKey">;

export class PortalEnvError extends Error {
  readonly missing: string[];
  constructor(missing: string[]) {
    super(`Missing portal environment variables: ${missing.join(", ")}`);
    this.name = "PortalEnvError";
    this.missing = missing;
  }
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * The two browser-safe keys. NEXT_PUBLIC_* values are inlined at build time
 * only when read as literal `process.env.NAME`, so they are spelled out here.
 */
export function portalPublicEnv(): PortalPublicEnv {
  const supabaseUrl = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const publishableKey = clean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const missing: string[] = [];
  if (!supabaseUrl) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!publishableKey) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !publishableKey) throw new PortalEnvError(missing);
  return { supabaseUrl, publishableKey };
}

/**
 * NEXT_PUBLIC_SUPABASE_URL or undefined, never throwing. For next.config.ts,
 * which must build (and serve the public site) even when the portal isn't set up.
 */
export function portalSupabaseUrlOrUndefined(): string | undefined {
  return clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
}

/**
 * The public Turnstile site key, or "" when unset (local and previews run the
 * sign-up form without the check). Spelled out so Next inlines it in the browser.
 */
export function turnstileSiteKey(): string {
  return clean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) ?? "";
}

/** The weekly digest's master switch: on only when PORTAL_DIGEST_ENABLED is exactly "true". */
export function digestEnabled(): boolean {
  return process.env.PORTAL_DIGEST_ENABLED === "true";
}

/** Shortest CRON_SECRET the digest route accepts; anything shorter counts as unset. */
export const CRON_SECRET_MIN_LENGTH = 32;

/** CRON_SECRET, trimmed, or null when unset or too short (the digest route then refuses every call). */
export function cronSecret(): string | null {
  const value = clean(process.env.CRON_SECRET);
  return value && value.length >= CRON_SECRET_MIN_LENGTH ? value : null;
}

const emailSchema = z.email();

/** A trimmed, valid email address from `name`, or null. There is never a default. */
function envEmail(name: string): string | null {
  const value = clean(process.env[name]);
  return value && emailSchema.safeParse(value).success ? value : null;
}

/** Where a failed or missed digest is reported (PORTAL_DIGEST_ALERT_EMAIL), or null for no alerts. */
export function digestAlertEmail(): string | null {
  return envEmail("PORTAL_DIGEST_ALERT_EMAIL");
}

/** WORD_DRAFT_SECRET (the Word This Week draft door), trimmed, or null when unset, too short or equal to CRON_SECRET. */
export function wordDraftSecret(): string | null {
  const value = clean(process.env.WORD_DRAFT_SECRET);
  if (!value || value.length < CRON_SECRET_MIN_LENGTH) return null;
  // One shared value must never open both doors.
  return value === clean(process.env.CRON_SECRET) ? null : value;
}

/** Who reviews each week's Word This Week draft (WORD_DRAFT_REVIEWER_EMAIL), or null when unset. */
export function wordDraftReviewerEmail(): string | null {
  return envEmail("WORD_DRAFT_REVIEWER_EMAIL");
}

/** Test mode (PORTAL_DIGEST_ONLY_TO): the digest goes to this one address only, or null for everyone. */
export function digestOnlyTo(): string | null {
  return envEmail("PORTAL_DIGEST_ONLY_TO");
}

/** Full server-side configuration. Throws PortalEnvError listing every missing required key. */
export function portalEnv(): PortalEnv {
  const supabaseUrl = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const publishableKey = clean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const emailFrom = clean(process.env.PORTAL_EMAIL_FROM);
  const siteUrl = clean(process.env.PORTAL_SITE_URL);

  const missing: string[] = [];
  if (!supabaseUrl) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!publishableKey) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!emailFrom) missing.push("PORTAL_EMAIL_FROM");
  if (!siteUrl) missing.push("PORTAL_SITE_URL");
  if (!supabaseUrl || !publishableKey || !emailFrom || !siteUrl) {
    throw new PortalEnvError(missing);
  }

  return {
    supabaseUrl,
    publishableKey,
    secretKey: clean(process.env.SUPABASE_SECRET_KEY),
    emailFrom,
    resendKey: clean(process.env.PORTAL_RESEND_API_KEY),
    siteUrl,
  };
}

/** The alerts master switch: on only when PORTAL_PUSH_ENABLED is exactly "true". */
export function pushEnabled(): boolean {
  return process.env.PORTAL_PUSH_ENABLED === "true";
}

/**
 * The VAPID public key, or null when unset. Browser-safe: spelled out as a
 * literal `process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY` so Next inlines it.
 */
export function vapidPublicKey(): string | null {
  return clean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) ?? null;
}

export type VapidServerConfig = { subject: string; publicKey: string; privateKey: string };

// mailto:<someone>@<somewhere>, or https://<host>. The scheme is matched in any case.
const VAPID_MAILTO = /^mailto:[^@\s]+@[^@\s]+$/i;
const VAPID_HTTPS = /^https:\/\/\S+$/i;

function validVapidSubject(subject: string): boolean {
  if (/localhost/i.test(subject)) return false;
  return VAPID_MAILTO.test(subject) || VAPID_HTTPS.test(subject);
}

/** Server-only VAPID details, or null unless all three are set and the subject is a real mailto: or https:// contact. */
export function vapidServerConfig(): VapidServerConfig | null {
  const subject = clean(process.env.VAPID_SUBJECT);
  const publicKey = vapidPublicKey();
  const privateKey = clean(process.env.VAPID_PRIVATE_KEY);
  if (!subject || !publicKey || !privateKey || !validVapidSubject(subject)) return null;
  return { subject, publicKey, privateKey };
}
