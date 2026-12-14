"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";

/**
 * `attempt` counts this form's submissions, so per-attempt widgets (Turnstile)
 * can remount. `seq` orders submissions across every form on the page.
 */
export type PortalFormState = {
  result: ActionResult | null;
  values: Record<string, string>;
  attempt: number;
  seq: number;
};

const SECRET_FIELDS = new Set(["password", "confirmPassword", "turnstileToken"]);
const INITIAL: PortalFormState = { result: null, values: {}, attempt: 0, seq: 0 };

// Page-wide submission order. Per-form attempt counts can't say which of two
// forms (or two actions on one form) ran last.
let lastSeq = 0;

/** Whichever state came from the more recent submission, or null before any. */
export function latestState(a: PortalFormState, b: PortalFormState): PortalFormState | null {
  if (a.seq === 0 && b.seq === 0) return null;
  return a.seq >= b.seq ? a : b;
}

/**
 * Wraps a server action for a form. React resets the form after each
 * submission, so the last non-secret values come back for `defaultValue`.
 */
export function usePortalAction(action: (formData: FormData) => Promise<ActionResult>) {
  return useActionState(async (prev: PortalFormState, formData: FormData): Promise<PortalFormState> => {
    const values = Object.fromEntries(
      [...formData.entries()].filter(
        (e): e is [string, string] => typeof e[1] === "string" && !SECRET_FIELDS.has(e[0]),
      ),
    );
    lastSeq += 1;
    const seq = lastSeq;
    return { result: await action(formData), values, attempt: prev.attempt + 1, seq };
  }, INITIAL);
}
