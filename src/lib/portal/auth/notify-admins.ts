import "server-only";
import { portalEnv } from "../env";
import { sendPortalEmail } from "../email/send";
import { pendingSignupEmail } from "../email/templates";
import { createPortalAdminClient } from "../supabase/admin";

/**
 * Emails every approved super admin about a newly confirmed sign-up (only they
 * can approve). Never throws:
 * a missing key, failed lookup or failed send returns false and is logged.
 */
export async function notifyAdminsOfSignup(userId: string): Promise<boolean> {
  try {
    const env = portalEnv();
    if (!env.secretKey) {
      console.warn("[portal signup] admin email skipped: SUPABASE_SECRET_KEY is not set");
      return false;
    }
    const admin = createPortalAdminClient();

    const [person, admins] = await Promise.all([
      admin
        .from("profiles")
        .select("full_name, email, phone, role_title, requested_ministries")
        .eq("id", userId)
        .maybeSingle(),
      admin.from("profiles").select("email, full_name").eq("church_role", "super_admin").eq("status", "approved"),
    ]);
    if (person.error || admins.error || !person.data) {
      console.error("[portal signup] admin email skipped: lookup failed", {
        person: person.error?.code ?? (person.data ? null : "missing"),
        admins: admins.error?.code ?? null,
      });
      return false;
    }

    const to = (admins.data ?? []).map((a) => a.email).filter(Boolean);
    if (to.length === 0) {
      console.warn("[portal signup] admin email skipped: no approved super admins");
      return false;
    }

    const p = person.data;
    const email = pendingSignupEmail(
      {
        fullName: p.full_name,
        email: p.email,
        phone: p.phone,
        roleTitle: p.role_title,
        ministries: p.requested_ministries ?? [],
      },
      env.siteUrl,
    );
    return await sendPortalEmail({ ...email, to, replyTo: p.email || undefined });
  } catch (err) {
    console.error("[portal signup] admin email failed", err instanceof Error ? err.name : "unknown");
    return false;
  }
}
