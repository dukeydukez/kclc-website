"use client";

import { useState, useTransition } from "react";
import { setShowOnline } from "@/lib/portal/account/actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { ONLINE_PREF_EVENT, type OnlinePrefDetail } from "@/lib/portal/online/presence";
import { FormMessage } from "../auth/fields";

const LABEL_ID = "show-online-label";
const HELP_ID = "show-online-help";
const GENERIC = "Something went wrong. Please try again.";

/** "Show me as online": saves the choice, then tells the open presence hook so it tracks or untracks at once. */
export function ShowOnlineSwitch({ initial, preview = false }: { initial: boolean; preview?: boolean }) {
  const [on, setOn] = useState(initial);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next);
    setResult(null);
    if (preview) return;
    startTransition(async () => {
      let outcome: ActionResult;
      try {
        outcome = await setShowOnline(next);
      } catch {
        outcome = { ok: false, error: GENERIC };
      }
      if (outcome.ok) {
        window.dispatchEvent(new CustomEvent<OnlinePrefDetail>(ONLINE_PREF_EVENT, { detail: { showOnline: next } }));
      } else {
        setOn(!next);
        setResult(outcome);
      }
    });
  }

  return (
    <div>
      <FormMessage result={result} />
      <div className="flex items-center justify-between gap-4">
        <div>
          <p id={LABEL_ID} className="font-semibold text-navy">
            Show me as online
          </p>
          <p id={HELP_ID} className="mt-1 text-sm text-subtext">
            Admins see a green dot when you have the portal open.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={LABEL_ID}
          aria-describedby={HELP_ID}
          disabled={pending}
          onClick={toggle}
          className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60"
        >
          <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${on ? "bg-navy" : "bg-line"}`}>
            <span className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${on ? "translate-x-5" : "translate-x-0"}`} />
          </span>
        </button>
      </div>
    </div>
  );
}
