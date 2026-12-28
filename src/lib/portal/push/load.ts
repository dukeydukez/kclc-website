import "server-only";
import { pushEnabled, vapidPublicKey } from "../env";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer } from "../view-as/viewer";
import { PUSH_CATEGORIES, type PushUserCategory } from "./payload";

export type PushPrefs = Record<PushUserCategory, boolean>;

export type PushDevice = { id: string; label: string; createdAt: string; lastSeenAt: string };

export type PushSettings = {
  kind: "ok";
  enabled: boolean;
  prefs: PushPrefs;
  devices: PushDevice[];
  isSuperAdmin: boolean;
  vapidKey: string | null;
};

export type PushSettingsLoad = PushSettings | { kind: "signed_out" } | { kind: "error" };

/** What the browser needs to show and use the opt-in: the switch and the public key, always together. */
export type PushClientConfig = { enabled: boolean; vapidKey: string | null };

/** The column defaults in push_prefs, for someone who hasn't changed a switch yet. */
export const DEFAULT_PUSH_PREFS: PushPrefs = {
  updates: true,
  forum_replies: true,
  event_decisions: true,
  plan_reviews: true,
  admin_signups: true,
  birthdays: false,
};

// Only these four. The endpoint and keys have no column grant and never reach the page.
const DEVICE_COLUMNS = "id, device_label, created_at, last_seen_at";
const PREF_COLUMNS = PUSH_CATEGORIES.join(", ");

export function pushClientConfig(): PushClientConfig {
  const enabled = pushEnabled();
  return { enabled, vapidKey: enabled ? vapidPublicKey() : null };
}

const OFF: PushSettings = {
  kind: "ok",
  enabled: false,
  prefs: DEFAULT_PUSH_PREFS,
  devices: [],
  isSuperAdmin: false,
  vapidKey: null,
};

function toPrefs(row: Partial<Record<PushUserCategory, unknown>> | null): PushPrefs {
  if (!row) return DEFAULT_PUSH_PREFS;
  return Object.fromEntries(
    PUSH_CATEGORIES.map((c) => [c, typeof row[c] === "boolean" ? row[c] : DEFAULT_PUSH_PREFS[c]]),
  ) as PushPrefs;
}

/** The Alerts section on My account, read as the signed-in person (RLS: own rows only). */
export async function loadPushSettings(): Promise<PushSettingsLoad> {
  if (!pushEnabled()) return OFF;
  try {
    const viewer = await getPortalViewer();
    // push_subscriptions and push_prefs stay on auth.uid() while viewing (they
    // would be the admin's own rows), so nothing is read as the person.
    if (!viewer || viewer.viewingAs) return { kind: "signed_out" };
    const uid = viewer.uid;
    const supabase = await createPortalServerClient();
    const [devices, prefs, profile] = await Promise.all([
      supabase.from("push_subscriptions").select(DEVICE_COLUMNS).order("created_at", { ascending: true }),
      supabase.from("push_prefs").select(PREF_COLUMNS).eq("profile_id", uid).maybeSingle(),
      supabase.from("profiles").select("church_role").eq("id", uid).maybeSingle(),
    ]);
    const failed = [devices, prefs, profile].find((r) => r.error);
    if (failed) {
      logPortalFailure("push settings load", failed.error);
      return { kind: "error" };
    }
    const rows = (devices.data ?? []) as { id: string; device_label: string; created_at: string; last_seen_at: string }[];
    return {
      kind: "ok",
      enabled: true,
      prefs: toPrefs(prefs.data as Partial<Record<PushUserCategory, unknown>> | null),
      devices: rows.map((d) => ({ id: d.id, label: d.device_label, createdAt: d.created_at, lastSeenAt: d.last_seen_at })),
      isSuperAdmin: (profile.data as { church_role?: string } | null)?.church_role === "super_admin",
      vapidKey: vapidPublicKey(),
    };
  } catch (err) {
    logPortalFailure("push settings load", err);
    return { kind: "error" };
  }
}
