"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";

export type PortalFormState = { result: ActionResult | null; values: Record<string, string> };

const SECRET_FIELDS = new Set(["password", "confirmPassword", "turnstileToken"]);
const INITIAL: PortalFormState = { result: null, values: {} };

/**
 * Wraps a server action for a form. React resets the form after each
 * submission, so the last non-secret values come back for `defaultValue`.
 */
export function usePortalAction(action: (formData: FormData) => Promise<ActionResult>) {
  return useActionState(async (_prev: PortalFormState, formData: FormData): Promise<PortalFormState> => {
    const values = Object.fromEntries(
      [...formData.entries()].filter(
        (e): e is [string, string] => typeof e[1] === "string" && !SECRET_FIELDS.has(e[0]),
      ),
    );
    return { result: await action(formData), values };
  }, INITIAL);
}
