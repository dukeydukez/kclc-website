"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type ActionResult, fieldErrorsOf } from "../auth/schema";
import { portalEnv } from "../env";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { feedMinistriesSchema, profileInputFromForm, profileSchema } from "./schema";

// Neutral copy only: Supabase error text never reaches the page.
const GENERIC = "Something went wrong. Please try again.";
const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const FIX_FIELDS = "Check the highlighted fields.";
const ACCOUNT_PATH = "/portal/account";
// Matches the calendar_feeds.token check constraint.
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43,}$/;

export type FeedLinkResult = { ok: true; url: string } | { ok: false; error: string };

type PortalClient = Awaited<ReturnType<typeof createPortalServerClient>>;

/**
 * The user-session client and the caller's id, or null when signed out. Every
 * action first returns readOnlyRefusal(), so this is never the viewed person.
 */
async function caller(): Promise<{ supabase: PortalClient; uid: string } | null> {
  const viewer = await getPortalViewer();
  if (!viewer || viewer.viewingAs) return null;
  return { supabase: await createPortalServerClient(), uid: viewer.uid };
}

const logFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : err instanceof Error ? err.name : "unknown";
  console.error(`[portal account] ${where} failed`, code);
};

export async function updateProfile(formData: FormData): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const parsed = profileSchema.safeParse(profileInputFromForm(formData));
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const input = parsed.data;

  try {
    const session = await caller();
    if (!session) return { ok: false, error: SIGNED_OUT };
    // Explicit columns, own row, user-session client: RLS and the guard trigger apply.
    const { error } = await session.supabase
      .from("profiles")
      .update({
        full_name: input.fullName,
        phone: input.phone,
        role_title: input.roleTitle,
        directory_show_email: input.directoryShowEmail,
        directory_show_phone: input.directoryShowPhone,
        email_announcements: input.emailAnnouncements,
        email_digest: input.emailDigest,
      })
      .eq("id", session.uid);
    if (error) {
      logFailure("profile update", error);
      return { ok: false, error: GENERIC };
    }
  } catch (err) {
    logFailure("profile update", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(ACCOUNT_PATH);
  return { ok: true, message: "Your profile is saved." };
}

/** Creates the caller's feed (the database picks the token) or rotates it. The URL is never logged. */
async function issueFeedToken(supabase: PortalClient, uid: string): Promise<string | null> {
  const existing = await supabase.from("calendar_feeds").select("profile_id").eq("profile_id", uid).maybeSingle();
  if (existing.error) {
    logFailure("feed lookup", existing.error);
    return null;
  }
  if (!existing.data) {
    const created = await supabase
      .from("calendar_feeds")
      .insert({ profile_id: uid, ministry_ids: null })
      .select("token")
      .single();
    if (created.error) logFailure("feed create", created.error);
    return created.data?.token ?? null;
  }
  const rotated = await supabase.schema("portal").rpc("rotate_calendar_feed");
  if (rotated.error) logFailure("feed rotate", rotated.error);
  return rotated.data ?? null;
}

export async function rotateCalendarFeedToken(): Promise<FeedLinkResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  try {
    const session = await caller();
    if (!session) return { ok: false, error: SIGNED_OUT };
    const token = await issueFeedToken(session.supabase, session.uid);
    if (!token || !TOKEN_SHAPE.test(token)) return { ok: false, error: GENERIC };
    const siteUrl = portalEnv().siteUrl.replace(/\/+$/, "");
    return { ok: true, url: `${siteUrl}/api/portal/calendar/${token}.ics` };
  } catch (err) {
    logFailure("feed link", err);
    return { ok: false, error: GENERIC };
  }
}

export async function setFeedMinistries(ids: string[]): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const parsed = feedMinistriesSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? FIX_FIELDS };
  // No ministries chosen means the whole calendar.
  const ministryIds = parsed.data.length > 0 ? parsed.data : null;

  try {
    const session = await caller();
    if (!session) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await session.supabase
      .from("calendar_feeds")
      .update({ ministry_ids: ministryIds })
      .eq("profile_id", session.uid)
      .select("profile_id");
    if (error) {
      logFailure("feed filter", error);
      return { ok: false, error: GENERIC };
    }
    if (!data || data.length === 0) return { ok: false, error: "Create your calendar link first." };
  } catch (err) {
    logFailure("feed filter", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(ACCOUNT_PATH);
  return { ok: true, message: "Calendar filter saved." };
}

/** Turns "Show me as online" on or off for the caller. The database guard also refuses anyone else's row. */
export async function setShowOnline(on: boolean): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const parsed = z.boolean().safeParse(on);
  if (!parsed.success) return { ok: false, error: GENERIC };

  try {
    const session = await caller();
    if (!session) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await session.supabase
      .from("profiles")
      .update({ show_online: parsed.data })
      .eq("id", session.uid)
      .select("id");
    if (error) {
      logFailure("show online", error);
      return { ok: false, error: GENERIC };
    }
    if (!data || data.length === 0) {
      logFailure("show online", new Error("no row updated"));
      return { ok: false, error: GENERIC };
    }
  } catch (err) {
    logFailure("show online", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(ACCOUNT_PATH);
  return { ok: true };
}

/** "Include birthdays" in the caller's own phone feed. Only that column has an update grant. */
export async function setFeedBirthdays(on: boolean): Promise<ActionResult> {
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;
  const parsed = z.boolean().safeParse(on);
  if (!parsed.success) return { ok: false, error: GENERIC };

  try {
    const session = await caller();
    if (!session) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await session.supabase
      .from("calendar_feeds")
      .update({ include_birthdays: parsed.data })
      .eq("profile_id", session.uid)
      .select("profile_id");
    if (error) {
      logFailure("feed birthdays", error);
      return { ok: false, error: GENERIC };
    }
    if (!data || data.length === 0) return { ok: false, error: "Create your calendar link first." };
  } catch (err) {
    logFailure("feed birthdays", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(ACCOUNT_PATH);
  return { ok: true };
}
