"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { FormMessage } from "../auth/fields";
import { useViewAs } from "../view-as/ViewAsContext";
import { DANGER, SECONDARY } from "./format";

type Props = {
  label: string;
  action: () => Promise<ActionResult>;
  /** When set, the first click asks this question and shows Confirm and Cancel. */
  confirm?: string;
  tone?: "danger" | "plain";
  /** Dev preview only: never call the server. */
  preview?: boolean;
};

/** Runs one admin action and shows its outcome. Destructive actions take a confirm step. Disabled while viewing as someone. */
export function ActionButton({ label, action, confirm, tone = "plain", preview = false }: Props) {
  const { readOnly } = useViewAs();
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const look = tone === "danger" ? DANGER : SECONDARY;

  const go = () => {
    setAsking(false);
    if (preview || readOnly) return;
    startTransition(async () => setResult(await action()));
  };

  return (
    <div className="inline-block align-top">
      {asking ? (
        <span role="group" aria-label={label} className="inline-flex flex-wrap items-center gap-2">
          <span className="text-sm text-darktext">{confirm}</span>
          <button type="button" className={look} onClick={go} disabled={pending}>
            Confirm
          </button>
          <button type="button" className={SECONDARY} onClick={() => setAsking(false)}>
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          // One line: "Reset two-step sign-in" broke at its hyphen in the People table.
          className={`${look} whitespace-nowrap`}
          disabled={pending || readOnly}
          onClick={() => (confirm ? setAsking(true) : go())}
        >
          {pending ? "Please wait…" : label}
        </button>
      )}
      {result ? (
        <div className="mt-2 max-w-sm">
          <FormMessage result={result} />
        </div>
      ) : null}
    </div>
  );
}
