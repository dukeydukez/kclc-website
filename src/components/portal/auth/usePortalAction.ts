"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";

/** `attempt` counts submissions, so per-attempt widgets (Turnstile) can remount. */
export type PortalFormState = { result: ActionResult | null; values: Record<string, string>; attempt: number };

const SECRET_FIELDS = new Set(["password", "confirmPassword", "turnstileToken"]);
const INITIAL: PortalFormState = { result: null, values: {}, attempt: 0 };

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
    return { result: await action(formData), values, attempt: prev.attempt + 1 };
  }, INITIAL);
}
