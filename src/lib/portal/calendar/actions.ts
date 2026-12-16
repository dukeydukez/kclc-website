"use server";

// Calendar writes, all made as the signed-in person so RLS and the guard_event
// trigger decide. The admin client is used only in decidedEventOwner, after
// the decision has been re-read as the user.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { fieldErrorsOf } from "../auth/schema";
import { sendPortalEmail } from "../email/send";
import { eventApprovedEmail, eventDeclinedEmail } from "../email/templates";
import { portalEnv } from "../env";
import { findBlackoutHits } from "./blackouts";
import { runEventChecks } from "./checks";
import { groupClashes } from "./clashes";
import { FIX_FIELDS, GENERIC, blackoutFieldErrors, mapEventWriteError } from "./errors";
import { formatTorontoRange } from "./format";
import { type EventFormFields, type EventValues, type FormVisibility, eventColumns, eventSchemaFor } from "./schema";
import { type CalendarCaller, calendarCaller, logCalendarFailure } from "./session";
import { decidedEventOwner } from "./owner-contact";
import { describeRepeat } from "./view";
import { torontoDateString } from "./zone";
import { nudgePushDrain } from "../push/nudge";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const LEADERSHIP_ONLY = "Only leadership can approve or decline events.";
const NOT_FOUND = "We couldn’t find that event.";
const CALENDAR = "/portal/calendar";
/** The website's public calendar (Task 10 may move this to a cache tag). */
const PUBLIC_CALENDAR = "/events";
const REASON_MAX = 500;

const eventId = z.uuid();
const reasonSchema = z.string().trim().max(REASON_MAX, `Use ${REASON_MAX} characters or fewer.`).optional();

export type SerializedClash = { eventId: string; title: string; startsAt: string };
export type SerializedGroup = { eventId: string; title: string; count: number; first: string };

/** Warnings shown before saving. They never block: the approver decides. */
export type EventCheck = {
  clashes: SerializedClash[];
  groups: SerializedGroup[];
  leadTime: boolean;
  /** Some repeats or bookings couldn't be checked, or a read failed. */
  incomplete: boolean;
  /** Field errors for a blackout refusal the save will hit (below leadership only). */
  blackout: Record<string, string> | null;
};

export type SaveResult = { ok: true; id: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

type SaveInput = EventFormFields & { eventId?: string };

const EMPTY_CHECK: EventCheck = { clashes: [], groups: [], leadTime: false, incomplete: false, blackout: null };

export async function checkEvent(input: SaveInput): Promise<EventCheck> {
  // Warnings only: who may publish is decided by saveEvent.
  const parsed = eventSchemaFor({ canPublish: true }).safeParse(input);
  if (!parsed.success) return EMPTY_CHECK;
  const id = input.eventId && eventId.safeParse(input.eventId).success ? input.eventId : null;
  try {
    const caller = await calendarCaller();
    if (!caller) return { ...EMPTY_CHECK, incomplete: true };
    const { clashCheck, blackout, leadTime } = await runEventChecks(caller, parsed.data, id);
    return {
      clashes: clashCheck.clashes.map((c) => ({ ...c, startsAt: c.startsAt.toISOString() })),
      groups: groupClashes(clashCheck.clashes).map((g) => ({ ...g, first: g.first.toISOString() })),
      leadTime,
      incomplete: clashCheck.truncated,
      blackout: caller.leadership ? null : blackoutFieldErrors(blackout.hits, torontoDateString(parsed.data.startsAt)),
    };
  } catch (err) {
    logCalendarFailure("event check", err);
    return { ...EMPTY_CHECK, incomplete: true };
  }
}

/** Rules the database can't phrase well, checked first so the person gets a field error. */
function roleErrors(caller: CalendarCaller, v: EventValues): Record<string, string> | null {
  if (caller.leadership) return null;
  if (v.visibility === "leadership") return { visibility: "Only leadership can make an event leadership-only." };
  if (v.ministryId === null) return { ministryId: "Choose one of your ministries." };
  return null;
}

/** Below leadership, every repeat must miss blackout dates; the trigger only checks the first. */
async function blackoutErrors(caller: CalendarCaller, v: EventValues): Promise<Record<string, string> | null> {
  if (caller.leadership) return null;
  const { data, error } = await caller.supabase.from("key_dates").select("date, label, is_blackout").eq("is_blackout", true);
  if (error) throw error;
  const series = { ...v, id: "candidate", locationBookable: false, status: "proposed" as const };
  const check = findBlackoutHits(series, (data ?? []).map((k) => ({ date: k.date, label: k.label, isBlackout: k.is_blackout })));
  if (check.truncated) return { recurrenceUntil: "We couldn’t check every repeat. End the repeat sooner and try again." };
  if (check.hits.length === 0) return null;
  return blackoutFieldErrors(check.hits, torontoDateString(v.startsAt));
}

async function write(caller: CalendarCaller, v: EventValues, id: string | null): Promise<SaveResult> {
  if (id === null) {
    const status = caller.leadership ? "confirmed" : "proposed";
    const { data, error } = await caller.supabase.from("events").insert({ ...eventColumns(v), status }).select("id").single();
    if (error || !data) {
      if (error) logCalendarFailure("event insert", error);
      return { ok: false, ...mapEventWriteError(error) };
    }
    return { ok: true, id: data.id };
  }
  const { data, error } = await caller.supabase.from("events").update(eventColumns(v)).eq("id", id).select("id");
  if (error) {
    logCalendarFailure("event update", error);
    return { ok: false, ...mapEventWriteError(error) };
  }
  return data && data.length > 0 ? { ok: true, id } : { ok: false, error: "You can’t edit this event." };
}

/** The stored event's visibility, read as the caller; null when it can't be seen. */
async function storedVisibility(caller: CalendarCaller, id: string): Promise<FormVisibility | null> {
  const { data, error } = await caller.supabase.from("events").select("visibility").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as { visibility?: FormVisibility } | null)?.visibility ?? null;
}

/** Creates (no eventId) or edits an event. Warnings were shown by checkEvent. */
export async function saveEvent(input: SaveInput): Promise<SaveResult> {
  // Shape first, without the session; who may publish is checked once the caller is known.
  const shaped = eventSchemaFor({ canPublish: true }).safeParse(input);
  if (!shaped.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(shaped.error) };
  const id = input.eventId ?? null;
  if (id !== null && !eventId.safeParse(id).success) return { ok: false, error: NOT_FOUND };

  let result: SaveResult;
  let wasPublic = false;
  let values: EventValues;
  try {
    const caller = await calendarCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const currentVisibility = id === null ? null : await storedVisibility(caller, id);
    wasPublic = currentVisibility === "public";
    const parsed = eventSchemaFor({ canPublish: caller.leadership, currentVisibility }).safeParse(input);
    if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
    values = parsed.data;
    const refused = roleErrors(caller, values) ?? (await blackoutErrors(caller, values));
    if (refused) return { ok: false, error: FIX_FIELDS, fieldErrors: refused };
    result = await write(caller, values, id);
  } catch (err) {
    logCalendarFailure("event save", err);
    return { ok: false, error: GENERIC };
  }
  if (result.ok) {
    revalidatePath(CALENDAR, "layout");
    revalidatePath("/portal");
    if (wasPublic || values.visibility === "public") revalidatePath(PUBLIC_CALENDAR);
  }
  return result;
}

type DecidedRow = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  recurrence: "none" | "weekly" | "monthly";
  recurrence_until: string | null;
  visibility: FormVisibility;
};

function whenOf(row: DecidedRow): string {
  const range = formatTorontoRange(new Date(row.starts_at), new Date(row.ends_at), row.all_day);
  const repeat = describeRepeat(row.recurrence, row.recurrence_until);
  return repeat ? `${range} (${repeat.toLowerCase()})` : range;
}

/** Emails the owner. Never throws; false when there's no address or the send failed. */
async function notifyOwner(caller: CalendarCaller, row: DecidedRow, reason: string | null, approved: boolean): Promise<boolean> {
  try {
    const owner = await decidedEventOwner(caller, row.id, approved ? "confirmed" : "declined");
    if (!owner) return false;
    const notice = { ownerName: owner.fullName || "there", title: row.title, when: whenOf(row), eventId: row.id };
    const siteUrl = portalEnv().siteUrl;
    const email = approved ? eventApprovedEmail(notice, siteUrl) : eventDeclinedEmail({ ...notice, reason }, siteUrl);
    return await sendPortalEmail({ to: owner.email, ...email });
  } catch (err) {
    logCalendarFailure("owner email", err);
    return false;
  }
}

/** Whether a decision that changed nothing was already in place. */
async function alreadyDecided(caller: CalendarCaller, id: string, status: "confirmed" | "declined"): Promise<boolean> {
  const { data, error } = await caller.supabase.from("events").select("status").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as { status?: string } | null)?.status === status;
}

/**
 * Approve or decline. The update only runs when the status changes, so a
 * repeat click writes nothing and emails no one. The owner's address is read
 * only after a re-read as the user shows this caller's decision in place.
 */
async function decide(id: string, status: "confirmed" | "declined", reason: string | null): Promise<ActionResult> {
  if (!eventId.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  const verb = status === "confirmed" ? "Approved" : "Declined";
  let row: DecidedRow;
  let caller: CalendarCaller;
  try {
    const found = await calendarCaller();
    if (!found) return { ok: false, error: SIGNED_OUT };
    if (!found.leadership) return { ok: false, error: LEADERSHIP_ONLY };
    caller = found;
    const { data, error } = await caller.supabase
      .from("events")
      .update({ status })
      .eq("id", id)
      .neq("status", status)
      .select("id, title, starts_at, ends_at, all_day, recurrence, recurrence_until, visibility")
      .maybeSingle();
    if (error) {
      logCalendarFailure(`event ${status}`, error);
      return { ok: false, error: mapEventWriteError(error).error };
    }
    if (!data) {
      return (await alreadyDecided(caller, id, status))
        ? { ok: true, message: `Already ${verb.toLowerCase()}. No email sent.` }
        : { ok: false, error: NOT_FOUND };
    }
    row = data as DecidedRow;
  } catch (err) {
    logCalendarFailure(`event ${status}`, err);
    return { ok: false, error: GENERIC };
  }
  const emailed = await notifyOwner(caller, row, reason, status === "confirmed");
  revalidatePath(CALENDAR, "layout");
  revalidatePath("/portal");
  if (row.visibility === "public") revalidatePath(PUBLIC_CALENDAR);
  return { ok: true, message: emailed ? `${verb}. We emailed the owner.` : `${verb}. We couldn’t email the owner.` };
}

/** The owner's alert is queued by the database; this only speeds it up. */
async function decideAndNudge(...args: Parameters<typeof decide>): Promise<ActionResult> {
  const result = await decide(...args);
  if (result.ok) nudgePushDrain();
  return result;
}

export async function approveEvent(id: string): Promise<ActionResult> {
  return decideAndNudge(id, "confirmed", null);
}

export async function declineEvent(id: string, reason?: string): Promise<ActionResult> {
  const parsed = reasonSchema.safeParse(reason);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? FIX_FIELDS };
  return decideAndNudge(id, "declined", parsed.data || null);
}

export async function deleteEvent(id: string): Promise<ActionResult> {
  if (!eventId.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  let wasPublic = false;
  try {
    const caller = await calendarCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await caller.supabase.from("events").delete().eq("id", id).select("id, visibility");
    if (error) {
      logCalendarFailure("event delete", error);
      return { ok: false, error: GENERIC };
    }
    if (!data || data.length === 0) return { ok: false, error: "Only the ministry lead or an admin can delete this event." };
    wasPublic = data.some((r) => r.visibility === "public");
  } catch (err) {
    logCalendarFailure("event delete", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(CALENDAR, "layout");
  revalidatePath("/portal");
  if (wasPublic) revalidatePath(PUBLIC_CALENDAR);
  return { ok: true, message: "Event deleted." };
}
