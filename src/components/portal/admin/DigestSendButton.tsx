"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { sendDigestNow } from "@/lib/portal/admin/digest-actions";
import { peopleCount } from "@/lib/portal/digest/preview";
import { FormMessage } from "../auth/fields";
import { PRIMARY, SECONDARY } from "./format";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

type Props = {
  weekStart: string;
  /** People who'd get an email right now. */
  count: number;
  /** Dev preview only: never call the server. */
  preview?: boolean;
};

const LABEL = "Send this week’s digest";

/** The manual send for a missed Monday, behind a confirm step. */
export function DigestSendButton({ weekStart, count, preview = false }: Props) {
  const { readOnly, firstName } = useViewAs();
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const go = () => {
    setAsking(false);
    if (preview || readOnly) return;
    startTransition(async () => setResult(await sendDigestNow({ weekStart })));
  };

  return (
    <div className="space-y-3">
      <ReadOnlyNote firstName={firstName} className="" />
      {asking ? (
        <div role="group" aria-label={LABEL} className="space-y-3 rounded border border-line bg-offwhite p-4">
          <p className="text-sm text-darktext">Send to {peopleCount(count)} now?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={PRIMARY} onClick={go} disabled={pending}>
              Send now
            </button>
            <button type="button" className={SECONDARY} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={PRIMARY} disabled={pending || readOnly} onClick={() => setAsking(true)}>
          {pending ? "Sending…" : LABEL}
        </button>
      )}
      <FormMessage result={result} />
    </div>
  );
}
