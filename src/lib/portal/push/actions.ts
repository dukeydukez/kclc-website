"use server";

import { headers } from "next/headers";
import type { ActionResult } from "../auth/schema";
import { allowPushSave } from "../auth/throttle";
import { pushEnabled } from "../env";
import { errorCode, logPortalFailure } from "../log";
import { loadBadgeCount } from "../seen/load";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { deviceLabelFrom } from "./device-label";
import { nudgePushDrain } from "./nudge";
import { deviceIdSchema, prefInputSchema, pushEndpointSchema, subscriptionInputSchema } from "./schema";
import { z } from "zod";
import { GENERIC_ERROR as GENERIC, TEST_SENT } from "@/components/portal/push/copy";

// Neutral copy only: database text never reaches the page. Endpoints and keys are never logged.
const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const COPY_BY_CODE: Readonly<Record<string, string>> = {
  "42501": SIGNED_OUT,
  "22023": "We couldn’t save this device. Try again.",
  "23514": "You have 10 devices with alerts. Remove one first.",
  "54000": "You’ve sent three tests this hour. Try again later.",
};
const SAVE_LIMITED = "You’ve tried this a lot in the last hour. Try again later.";
const SAVE_UNAVAILABLE = "Alerts can’t be set up right now. Try again in a few minutes.";

export type SaveSubscriptionResult = { ok: true; deviceId: string | null } | { ok: false; error: string };
export type TouchResult = { ok: true; owned: boolean } | { ok: false };

type PortalClient = Awaited<ReturnType<typeof createPortalServerClient>>;

const touchSchema = z.object({ endpoint: pushEndpointSchema });

function refused(where: string, err: unknown): { ok: false; error: string } {
  logPortalFailure(where, err);
  return { ok: false, error: COPY_BY_CODE[errorCode(err)] ?? GENERIC };
}

/**
 * The caller's session client, or null when signed out. Every action checks this
 * itself: the proxy is never the only gate. Approval and two-step are checked
 * again in SQL by each RPC (42501) and by RLS on the table.
 */
async function session(): Promise<PortalClient | null> {
  return (await sessionWithUser())?.supabase ?? null;
}

/** Null while viewing as someone too: every action refuses that first, so this is a backstop. */
async function sessionWithUser(): Promise<{ supabase: PortalClient; userId: string } | null> {
  const viewer = await getPortalViewer();
  if (!viewer || viewer.viewingAs) return null;
  return { supabase: await createPortalServerClient(), userId: viewer.uid };
}

/** Saves this device's subscription. Only ever called from the person's tap on "Turn on alerts". */
export async function savePushSubscription(input: unknown): Promise<SaveSubscriptionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  if (!pushEnabled()) return { ok: false, error: GENERIC };
  const parsed = subscriptionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: COPY_BY_CODE["22023"] };
  try {
    const signedIn = await sessionWithUser();
    if (!signedIn) return { ok: false, error: SIGNED_OUT };
    const { supabase, userId } = signedIn;
    // Per person, fails closed: an outage refuses the save rather than skipping the limit.
    const throttle = await allowPushSave(userId);
    if (throttle === "limited") return { ok: false, error: SAVE_LIMITED };
    if (throttle !== "allowed") return { ok: false, error: SAVE_UNAVAILABLE };
    // The label is a fixed word from the user agent; the raw string is never stored or sent on.
    const label = deviceLabelFrom((await headers()).get("user-agent"));
    const { data, error } = await supabase.schema("portal").rpc("save_push_subscription", {
      p_endpoint: parsed.data.endpoint,
      p_p256dh: parsed.data.keys.p256dh,
      p_auth: parsed.data.keys.auth,
      p_device_label: label,
    });
    if (error) return refused("push save", error);
    // Null when the endpoint is someone else's and the keys don't match: shown as a save, so it can't probe.
    return { ok: true, deviceId: typeof data === "string" ? data : null };
  } catch (err) {
    return refused("push save", err);
  }
}

/** Removes this device's row: "Turn off on this device" and the handover. The keys prove the device is in hand. */
export async function forgetPushDevice(input: unknown): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const parsed = subscriptionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: GENERIC };
  try {
    const supabase = await session();
    if (!supabase) return { ok: false, error: SIGNED_OUT };
    const { error } = await supabase.schema("portal").rpc("forget_push_endpoint", {
      p_endpoint: parsed.data.endpoint,
      p_p256dh: parsed.data.keys.p256dh,
      p_auth: parsed.data.keys.auth,
    });
    if (error) return refused("push forget", error);
    return { ok: true };
  } catch (err) {
    return refused("push forget", err);
  }
}

/** Removes one of the caller's devices from the list. RLS limits the delete to their own rows. */
export async function removePushDevice(input: unknown): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const parsed = deviceIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: GENERIC };
  try {
    const supabase = await session();
    if (!supabase) return { ok: false, error: SIGNED_OUT };
    const { error } = await supabase.from("push_subscriptions").delete().eq("id", parsed.data.id);
    if (error) return refused("push remove", error);
    return { ok: true };
  } catch (err) {
    return refused("push remove", err);
  }
}

/** One switch, through portal.set_push_pref (never a direct upsert). */
export async function setPushPref(input: unknown): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  if (!pushEnabled()) return { ok: false, error: GENERIC };
  const parsed = prefInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: GENERIC };
  try {
    const supabase = await session();
    if (!supabase) return { ok: false, error: SIGNED_OUT };
    const { error } = await supabase
      .schema("portal")
      .rpc("set_push_pref", { p_category: parsed.data.category, p_on: parsed.data.on });
    if (error) return refused("push pref", error);
    return { ok: true };
  } catch (err) {
    return refused("push pref", err);
  }
}

/** Queues "Alerts are on" for the caller (three an hour), then nudges the drain. */
export async function sendTestPush(): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  if (!pushEnabled()) return { ok: false, error: GENERIC };
  try {
    const supabase = await session();
    if (!supabase) return { ok: false, error: SIGNED_OUT };
    const { error } = await supabase.schema("portal").rpc("queue_test_push", undefined);
    if (error) return refused("push test", error);
  } catch (err) {
    return refused("push test", err);
  }
  nudgePushDrain();
  return { ok: true, message: TEST_SENT };
}

/**
 * Whether this device's endpoint is saved as the caller's, refreshing its
 * last_seen_at when it is. `ok: false` on any failure: the caller must then do
 * nothing, never treat it as "not owned". The endpoint travels only in the RPC body.
 */
export async function touchPushDevice(input: unknown): Promise<TouchResult> {
  // It refreshes last_seen_at on the admin's own device row: skipped while viewing.
  if (readOnlyRefusal(await getPortalViewer())) return { ok: false };
  if (!pushEnabled()) return { ok: false };
  const parsed = touchSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    const supabase = await session();
    if (!supabase) return { ok: false };
    const { data, error } = await supabase
      .schema("portal")
      .rpc("touch_push_subscription", { p_endpoint: parsed.data.endpoint });
    if (error || typeof data !== "boolean") {
      logPortalFailure("push touch", error ?? new Error("no answer"));
      return { ok: false };
    }
    return { ok: true, owned: data };
  } catch (err) {
    logPortalFailure("push touch", err);
    return { ok: false };
  }
}

/** The app-icon count for BadgeSync, or null (alerts off, the read failed, or viewing as someone). */
export async function loadMyBadge(): Promise<number | null> {
  // The badge is on the admin's own device, so the person's count never lands there.
  if (readOnlyRefusal(await getPortalViewer())) return null;
  if (!pushEnabled()) return null;
  return loadBadgeCount();
}
