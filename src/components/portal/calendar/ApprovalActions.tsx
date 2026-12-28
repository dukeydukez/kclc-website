"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { approveEvent, declineEvent } from "@/lib/portal/calendar/actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { FormMessage } from "../auth/fields";
import { Button } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

const REASON_MAX = 500;

/** Approve, or decline with an optional reason. Both email the owner. */
export function ApprovalActions({ eventId, canApprove, canDecline, title }: { eventId: string; canApprove: boolean; canDecline: boolean; title: string }) {
  const { readOnly, firstName } = useViewAs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const reasonId = useId();
  const hintId = useId();

  if (!canApprove && !canDecline) return null;

  function run(action: () => Promise<ActionResult>) {
    if (readOnly) return;
    startTransition(async () => {
      const outcome = await action();
      setResult(outcome);
      if (outcome.ok) {
        setDeclining(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      <FormMessage result={result} />
      <ReadOnlyNote firstName={firstName} className="" />
      {declining ? (
        <div className="space-y-2">
          <label htmlFor={reasonId} className="block text-sm font-semibold text-navy">
            Reason for declining <span className="font-normal text-subtext">(optional)</span>
          </label>
          <p id={hintId} className="max-w-[56ch] text-xs text-subtext">
            We include it in the email to the person who proposed it.
          </p>
          <textarea
            id={reasonId}
            value={reason}
            maxLength={REASON_MAX}
            rows={3}
            aria-describedby={hintId}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded border border-line bg-white px-3 py-2 text-sm text-darktext focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={pending} onClick={() => run(() => declineEvent(eventId, reason))}>
              {pending ? "Please wait…" : "Decline event"}
            </Button>
            <Button variant="secondary" disabled={pending} onClick={() => setDeclining(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canApprove ? (
            <Button variant="primary" disabled={pending || readOnly} onClick={() => run(() => approveEvent(eventId))} aria-label={`Approve ${title}`}>
              {pending ? "Please wait…" : "Approve"}
            </Button>
          ) : null}
          {canDecline ? (
            <Button variant="secondary" disabled={pending || readOnly} onClick={() => setDeclining(true)} aria-label={`Decline ${title}`}>
              Decline
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
