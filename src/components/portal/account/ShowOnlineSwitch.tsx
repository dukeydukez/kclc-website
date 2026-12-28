"use client";

import { useState, useTransition, type ComponentProps } from "react";
import { setShowOnline } from "@/lib/portal/account/actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { announcePref } from "@/lib/portal/online/prefSync";
import { FormMessage } from "../auth/fields";
import { useViewAs } from "../view-as/ViewAsContext";

const LABEL_ID = "show-online-label";
const HELP_ID = "show-online-help";
const GENERIC = "Something went wrong. Please try again.";

const savedLine = (on: boolean) => (on ? "Saved. Admins can see you’re online." : "Saved. You’re hidden from admins.");

/** "Show me as online": saves the choice, then tells every open tab's presence hook so each tracks or untracks at once. */
function ShowOnlineSwitchBody({
  initial,
  preview = false,
  previewState,
}: {
  initial: boolean;
  preview?: boolean;
  /** Dev preview only: freeze a state for screenshots. A toggle in preview mode never calls the server. */
  previewState?: "saved" | "error" | "pending";
}) {
  const [on, setOn] = useState(initial);
  const [result, setResult] = useState<ActionResult | null>(previewState === "error" ? { ok: false, error: GENERIC } : null);
  const [saved, setSaved] = useState(previewState === "saved" ? savedLine(initial) : "");
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next);
    setResult(null);
    setSaved("");
    if (preview) {
      setSaved(savedLine(next));
      return;
    }
    startTransition(async () => {
      let outcome: ActionResult;
      try {
        outcome = await setShowOnline(next);
      } catch {
        outcome = { ok: false, error: GENERIC };
      }
      if (outcome.ok) {
        announcePref(next);
        setSaved(savedLine(next));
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
            Admins can see when you’re in the portal. A tab left open in the background still counts for up to 10 minutes.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={LABEL_ID}
          aria-describedby={HELP_ID}
          disabled={pending || previewState === "pending"}
          onClick={toggle}
          className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60"
        >
          <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${on ? "bg-navy" : "bg-line"}`}>
            <span className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-standard motion-reduce:transition-none ${on ? "translate-x-5" : "translate-x-0"}`} />
          </span>
        </button>
      </div>
      {/* Always mounted so screen readers pick up the text when it appears. */}
      <p aria-live="polite" className="mt-2 min-h-5 text-sm text-subtext">
        {saved}
      </p>
    </div>
  );
}

/**
 * Never shown while viewing as someone: the switch is the person's private choice, and saving it is a write.
 */
export function ShowOnlineSwitch(props: ComponentProps<typeof ShowOnlineSwitchBody>) {
  const { readOnly } = useViewAs();
  return readOnly ? null : <ShowOnlineSwitchBody {...props} />;
}
