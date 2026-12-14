import { z } from "zod";
import { logPortalNotice } from "./log";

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

let warnedPlanningForm = false;

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The 2027 planning form (PORTAL_PLANNING_FORM_URL), trimmed, or null. Only an
 * https: URL is returned; anything else is treated as unset and warned about
 * once per server process, so a typo never becomes a broken or unsafe link.
 */
export function planningFormUrl(): string | null {
  const value = clean(process.env.PORTAL_PLANNING_FORM_URL);
  if (!value) return null;
  if (isHttps(value)) return value;
  if (!warnedPlanningForm) {
    warnedPlanningForm = true;
    logPortalNotice("PORTAL_PLANNING_FORM_URL is set but isn’t an https URL; the planning form link stays hidden");
  }
  return null;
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
