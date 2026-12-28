import "server-only";
import { unstable_rethrow } from "next/navigation";
import { signAvatarUrl } from "../avatars/sign";
import { planTotpSetup } from "../security/factors";
import { type MyDetails, toMyDetails } from "../birthdays/load";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer } from "../view-as/viewer";
import { type PushSettings, loadPushSettings } from "../push/load";
import type { ChurchRole } from "../database.aliases";

export type AccountView = {
  email: string;
  churchRole: ChurchRole;
  mfaRequiredFrom: string | null;
  hasTotp: boolean;
  /** A one-hour signed link to their own picture, or null. */
  avatarUrl: string | null;
  /** A picture is stored, whether or not its link signed. */
  hasPicture: boolean;
  /** Whether admins may see this person as online. */
  showOnline: boolean;
  profile: {
    fullName: string;
    phone: string;
    roleTitle: string;
    directoryShowEmail: boolean;
    directoryShowPhone: boolean;
    emailAnnouncements: boolean;
    emailDigest: boolean;
  };
  feed: { exists: boolean; ministryIds: string[]; includeBirthdays: boolean };
  /** The caller's own About you answers, read through portal.my_details(). */
  details: MyDetails;
  ministries: { id: string; name: string }[];
  /** The Alerts section (enabled: false when the switch is off), or null when it couldn't load. */
  alerts: PushSettings | null;
};

export type AccountLoad = { kind: "ok"; view: AccountView } | { kind: "signed_out" } | { kind: "error" };

/** Everything the account page shows, read as the signed-in person. Never reads the feed token. */
export async function loadAccount(): Promise<AccountLoad> {
  try {
    const viewer = await getPortalViewer();
    // Account details are private, and the feed, alerts and two-step factors
    // would be the admin's own: nothing is read while viewing as someone.
    if (!viewer || viewer.viewingAs) return { kind: "signed_out" };
    const uid = viewer.uid;
    const supabase = await createPortalServerClient();

    const [profile, access, contact, factors, feed, ministries, online, details, alerts] = await Promise.all([
      // Only the shared columns are selectable by `authenticated` (migration 0800): the
      // two-step date and email preferences come from my_access(), contact from the rpc.
      supabase
        .from("profiles")
        .select("full_name, role_title, church_role, directory_show_email, directory_show_phone, avatar_path")
        .eq("id", uid)
        .maybeSingle(),
      supabase.schema("portal").rpc("my_access"),
      supabase.schema("portal").rpc("profile_contact", { p_profile: uid }),
      supabase.auth.mfa.listFactors(),
      supabase.from("calendar_feeds").select("ministry_ids, include_birthdays").eq("profile_id", uid).maybeSingle(),
      supabase.from("ministries").select("id, name").eq("archived", false).order("sort_order").order("name"),
      // The switch is private: no column grant, only the caller's own value through this rpc.
      supabase.schema("portal").rpc("my_show_online"),
      // The year is the caller's own: no column grant, only this rpc.
      supabase.schema("portal").rpc("my_details"),
      // Never throws. The one place the alert tables are read; a failure hides only that section.
      loadPushSettings(),
    ]);
    const failed = [profile, access, contact, factors, feed, ministries, online, details].find((r) => r.error);
    const own = access.data?.[0];
    const mine = details.data?.[0];
    if (failed || !profile.data || !own || !mine || typeof online.data !== "boolean") {
      console.error("[portal account] load failed", failed?.error?.name ?? "no profile row");
      return { kind: "error" };
    }

    const p = profile.data;
    const c = contact.data?.[0];
    const avatarUrl = await signAvatarUrl(supabase, p.avatar_path);
    return {
      kind: "ok",
      view: {
        email: c?.email ?? "",
        churchRole: p.church_role,
        mfaRequiredFrom: own.mfa_required_from,
        hasTotp: planTotpSetup(factors.data?.all ?? []).verifiedId !== null,
        avatarUrl,
        hasPicture: p.avatar_path !== null,
        showOnline: online.data,
        profile: {
          fullName: p.full_name,
          phone: c?.phone ?? "",
          roleTitle: p.role_title ?? "",
          directoryShowEmail: p.directory_show_email,
          directoryShowPhone: p.directory_show_phone,
          emailAnnouncements: own.email_announcements,
          emailDigest: own.email_digest,
        },
        feed: {
          exists: Boolean(feed.data),
          ministryIds: feed.data?.ministry_ids ?? [],
          includeBirthdays: feed.data?.include_birthdays ?? false,
        },
        details: toMyDetails(mine),
        ministries: ministries.data ?? [],
        alerts: alerts.kind === "ok" ? alerts : null,
      },
    };
  } catch (err) {
    // Next's dynamic-rendering and redirect signals must propagate.
    unstable_rethrow(err);
    console.error("[portal account] load threw", err instanceof Error ? err.name : "unknown");
    return { kind: "error" };
  }
}
