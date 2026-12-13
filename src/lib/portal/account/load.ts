import "server-only";
import { unstable_rethrow } from "next/navigation";
import { planTotpSetup } from "../security/factors";
import { createPortalServerClient } from "../supabase/server";
import type { ChurchRole } from "../database.types";

export type AccountView = {
  email: string;
  churchRole: ChurchRole;
  mfaRequiredFrom: string | null;
  hasTotp: boolean;
  profile: {
    fullName: string;
    phone: string;
    roleTitle: string;
    directoryShowEmail: boolean;
    directoryShowPhone: boolean;
    emailAnnouncements: boolean;
  };
  feed: { exists: boolean; ministryIds: string[] };
  ministries: { id: string; name: string }[];
};

export type AccountLoad = { kind: "ok"; view: AccountView } | { kind: "signed_out" } | { kind: "error" };

/** Everything the account page shows, read as the signed-in person. Never reads the feed token. */
export async function loadAccount(): Promise<AccountLoad> {
  try {
    const supabase = await createPortalServerClient();
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData?.user?.id;
    if (!uid) return { kind: "signed_out" };

    const [profile, contact, factors, feed, ministries] = await Promise.all([
      // email and phone aren't selectable by `authenticated`: list columns, read contact via the rpc.
      supabase
        .from("profiles")
        .select("full_name, role_title, church_role, mfa_required_from, directory_show_email, directory_show_phone, email_announcements")
        .eq("id", uid)
        .maybeSingle(),
      supabase.schema("portal").rpc("profile_contact", { p_profile: uid }),
      supabase.auth.mfa.listFactors(),
      supabase.from("calendar_feeds").select("ministry_ids").eq("profile_id", uid).maybeSingle(),
      supabase.from("ministries").select("id, name").eq("archived", false).order("sort_order").order("name"),
    ]);
    const failed = [profile, contact, factors, feed, ministries].find((r) => r.error);
    if (failed || !profile.data) {
      console.error("[portal account] load failed", failed?.error?.name ?? "no profile row");
      return { kind: "error" };
    }

    const p = profile.data;
    const c = contact.data?.[0];
    return {
      kind: "ok",
      view: {
        email: c?.email ?? "",
        churchRole: p.church_role,
        mfaRequiredFrom: p.mfa_required_from,
        hasTotp: planTotpSetup(factors.data?.all ?? []).verifiedId !== null,
        profile: {
          fullName: p.full_name,
          phone: c?.phone ?? "",
          roleTitle: p.role_title ?? "",
          directoryShowEmail: p.directory_show_email,
          directoryShowPhone: p.directory_show_phone,
          emailAnnouncements: p.email_announcements,
        },
        feed: { exists: Boolean(feed.data), ministryIds: feed.data?.ministry_ids ?? [] },
        ministries: ministries.data ?? [],
      },
    };
  } catch (err) {
    // Next's dynamic-rendering and redirect signals must propagate.
    unstable_rethrow(err);
    console.error("[portal account] load threw", err instanceof Error ? err.name : "unknown");
    return { kind: "error" };
  }
}
