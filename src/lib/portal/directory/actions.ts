"use server";

// "Contact me": the sender never sees the recipient's address. The rate limit
// and the recipient check live in portal.record_contact(), called as the
// signed-in sender. Only when it says yes does relayContact read addresses
// with the service role and send.
import { fieldErrorsOf } from "../auth/schema";
import { calendarCaller } from "../calendar/session";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { relayContact } from "./relay";
import { CONTACT_LIMIT_MESSAGE, type ContactFields, contactSchema } from "./schema";

export type ContactResult = { ok: true; message: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const FIX_FIELDS = "Check the highlighted fields.";
const GENERIC = "Something went wrong. Please try again.";
const NOT_SENT = "Your message didn’t go out. Please try again later.";
const SENT = "Message sent. Their reply will come to your email.";

const logFailure = (where: string, err: unknown) => {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code: unknown }).code)
      : err instanceof Error
        ? err.name
        : "unknown";
  console.error(`[portal directory] ${where} failed`, code);
};

export async function contactPerson(input: ContactFields): Promise<ContactResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const { toProfileId, message } = parsed.data;

  // relayContact reads both addresses with the service role: never as a viewed person.
  const readOnly = readOnlyRefusal(await getPortalViewer());
  if (readOnly) return readOnly;

  let senderId: string;
  try {
    const caller = await calendarCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await caller.supabase.schema("portal").rpc("record_contact", { p_to: toProfileId });
    if (error) {
      logFailure("contact record", error);
      return { ok: false, error: GENERIC };
    }
    if (data !== true) return { ok: false, error: CONTACT_LIMIT_MESSAGE };
    senderId = caller.uid;
  } catch (err) {
    logFailure("contact", err);
    return { ok: false, error: GENERIC };
  }

  const outcome = await relayContact({ senderId, recipientId: toProfileId, message });
  return outcome === "sent" ? { ok: true, message: SENT } : { ok: false, error: NOT_SENT };
}
