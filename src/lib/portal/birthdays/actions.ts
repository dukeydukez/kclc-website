"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { safePortalNext, torontoDate } from "../access";
import type { ActionResult } from "../auth/schema";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer, readOnlyRefusal } from "../view-as/viewer";
import { detailsInputFromForm, detailsSchemaFor } from "./schema";

// Neutral copy only: database error text never reaches the page.
const GENERIC = "Something went wrong. Please try again.";
const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const FIX_FIELDS = "Check the highlighted fields.";
const ACCOUNT_PATH = "/portal/account";

/**
 * Friendly copy per field. Custom issues (a date that doesn't exist, a year out
 * of range, a long name) keep the schema's own words; Zod's built-in messages
 * ("Invalid input") never reach the page.
 */
function detailsFieldErrors(error: z.ZodError, currentYear: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const [top, field] = issue.path.map(String);
    let key: string;
    let message: string;
    if (top === "preferredName") {
      key = "preferredName";
      message = issue.message;
    } else if (field === "month") {
      key = "month";
      message = issue.code === "custom" ? issue.message : "Choose a month.";
    } else if (field === "day") {
      key = "day";
      message = issue.code === "custom" ? issue.message : "Choose a day.";
    } else if (field === "year") {
      key = "year";
      message = issue.code === "custom" ? issue.message : `Enter a year from 1900 to ${currentYear}, or leave it blank.`;
    } else {
      key = "share";
      message = "Choose whether to share your birthday.";
    }
    if (!(key in out)) out[key] = message;
  }
  return out;
}

/**
 * Saves the caller's preferred name and birthday. The RPC re-checks approval,
 * two-step and every rule. From the About you gate (`next` set) it redirects
 * on success; from My account it returns "Saved.".
 */
export async function saveMyDetails(formData: FormData): Promise<ActionResult> {
  const currentYear = Number(torontoDate(Date.now()).slice(0, 4));
  const rawNext = formData.get("next");
  const next = typeof rawNext === "string" ? safePortalNext(rawNext) : null;

  try {
    // Session first, so a signed-out poster gets the session-ended copy, not field errors.
    const viewer = await getPortalViewer();
    if (!viewer) return { ok: false, error: SIGNED_OUT };
    const readOnly = readOnlyRefusal(viewer);
    if (readOnly) return readOnly;
    const uid = viewer.uid;
    const supabase = await createPortalServerClient();

    const parsed = detailsSchemaFor(currentYear).safeParse(detailsInputFromForm(formData));
    if (!parsed.success) {
      return { ok: false, error: FIX_FIELDS, fieldErrors: detailsFieldErrors(parsed.error, currentYear) };
    }
    const { preferredName, birthday } = parsed.data;

    // The form pre-fills the full name. Saved untouched, it would shadow the
    // first-name fallback and any later correction, so it's stored as no
    // preferred name. The full name comes from the caller's own row, never the post.
    const own = await supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();
    if (own.error || !own.data) {
      logPortalFailure("about you full name", own.error ?? new Error("no profile row"));
      return { ok: false, error: GENERIC };
    }
    const sameAsFullName = preferredName !== null && preferredName === own.data.full_name.trim();

    const { error } = await supabase.schema("portal").rpc("set_my_details", {
      p_preferred_name: sameAsFullName ? null : preferredName,
      p_month: birthday.share ? birthday.month : null,
      p_day: birthday.share ? birthday.day : null,
      p_year: birthday.share ? (birthday.year ?? null) : null,
    });
    if (error) {
      logPortalFailure("about you save", error);
      return { ok: false, error: error.code === "22023" ? FIX_FIELDS : GENERIC };
    }
  } catch (err) {
    logPortalFailure("about you save", err);
    return { ok: false, error: GENERIC };
  }

  revalidatePath(ACCOUNT_PATH);
  // Outside the try: redirect() works by throwing.
  if (next !== null) redirect(next);
  return { ok: true, message: "Saved." };
}
