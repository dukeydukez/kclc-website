"use client";

// The Admin on/off switches: "Can approve plans" on a person, "Writes a 2027
// plan" on a ministry (both need an admin at aal2) and "Sensitive" on a
// ministry folder (super admins only). Each saves as soon as it's flipped and
// flips back if the server refuses.
import { useState, useTransition } from "react";
import { setMinistryWritesPlan, setPlanApprover } from "@/lib/portal/admin/actions";
import { setFolderSensitive } from "@/lib/portal/admin/content-actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import { FormMessage } from "../auth/fields";
import { useViewAs } from "../view-as/ViewAsContext";

const GENERIC = "Something went wrong. Please try again.";

const SWITCHES = {
  approver: {
    label: "Can approve plans",
    help: "Can mark a ministry plan Final after the Board decides. Leadership and admins only.",
    save: setPlanApprover,
  },
  writesPlan: { label: "Writes a 2027 plan", help: null, save: setMinistryWritesPlan },
  sensitive: { label: SENSITIVE_COPY.adminSwitchLabel, help: SENSITIVE_COPY.adminSwitchHint, save: (id: string, on: boolean) => setFolderSensitive(id, on) },
} as const;

export function PlanSwitch({
  kind,
  targetId,
  initial,
  preview = false,
  bare,
  onChange,
}: {
  kind: keyof typeof SWITCHES;
  /** The profile (approver), ministry (writesPlan) or folder (sensitive) the switch belongs to. */
  targetId: string;
  initial: boolean;
  /** Dev preview only: flips locally and never calls the server. */
  preview?: boolean;
  /** A table column holds the switch alone: no visible label or hint. `name` is its accessible name; `describedBy` is the id of a hint elsewhere. */
  bare?: { name: string; describedBy?: string };
  /** Called with the switch's live state each time it changes, including when a refused save flips it back. */
  onChange?: (on: boolean) => void;
}) {
  const { readOnly } = useViewAs();
  const { label, help, save } = SWITCHES[kind];
  const [on, setOn] = useState(initial);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const labelId = `${kind}-${targetId}-label`;
  const helpId = `${kind}-${targetId}-help`;

  function toggle() {
    if (readOnly) return;
    const next = !on;
    setOn(next);
    onChange?.(next);
    setResult(null);
    if (preview) return;
    startTransition(async () => {
      let outcome: ActionResult;
      try {
        outcome = await save(targetId, next);
      } catch {
        outcome = { ok: false, error: GENERIC };
      }
      if (!outcome.ok) {
        setOn(!next);
        onChange?.(!next);
      }
      setResult(outcome);
    });
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        {bare ? null : (
          <div>
            <p id={labelId} className="font-semibold text-navy">
              {label}
            </p>
            {help ? (
              <p id={helpId} className="mt-1 max-w-[56ch] text-sm text-subtext">
                {help}
              </p>
            ) : null}
          </div>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={bare ? undefined : labelId}
          aria-label={bare?.name}
          aria-describedby={bare ? bare.describedBy : help ? helpId : undefined}
          disabled={pending || readOnly}
          onClick={toggle}
          className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60"
        >
          <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${on ? "bg-navy" : "bg-line"}`}>
            <span className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-standard motion-reduce:transition-none ${on ? "translate-x-5" : "translate-x-0"}`} />
          </span>
        </button>
      </div>
      <div className="mt-2">
        <FormMessage result={result} />
      </div>
    </div>
  );
}
