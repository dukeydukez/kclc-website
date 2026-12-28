import "server-only";
import { createPortalAdminClient } from "../supabase/admin";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { type CalendarCaller, logCalendarFailure } from "./session";

// The one service-role read in the calendar actions. It runs only after the
// approve/decline action re-reads the event as the signed-in user and sees
// its own decision in place: the status it just set and approved_by = the
// caller (guard_event stamps both). Then it reads one profile by id with
// explicit columns. The address goes to the email and never back to the caller.

export type OwnerContact = { fullName: string | null; email: string };

type Decided = { status: string; approved_by: string | null; owner_id: string | null };
type Owner = { full_name: string | null; email: string | null; status: string };

/** The owner of an event this caller just decided, or null. Never throws. */
export async function decidedEventOwner(
  caller: CalendarCaller,
  eventId: string,
  status: "confirmed" | "declined",
): Promise<OwnerContact | null> {
  try {
    // No owner address is read on behalf of a viewed person.
    if (readOnlyRefusal(await getPortalViewer())) return null;
    const reread = await caller.supabase.from("events").select("status, approved_by, owner_id").eq("id", eventId).maybeSingle();
    if (reread.error) {
      logCalendarFailure("decision re-read", reread.error);
      return null;
    }
    const row = reread.data as Decided | null;
    if (!row || row.status !== status || row.approved_by !== caller.uid || !row.owner_id) return null;

    const { data, error } = await createPortalAdminClient()
      .from("profiles")
      .select("full_name, email, status")
      .eq("id", row.owner_id)
      .maybeSingle();
    if (error) {
      logCalendarFailure("owner read", error);
      return null;
    }
    const owner = data as Owner | null;
    const email = owner?.email?.trim();
    if (!owner || owner.status !== "approved" || !email) return null;
    return { fullName: owner.full_name, email };
  } catch (err) {
    logCalendarFailure("owner contact", err);
    return null;
  }
}
