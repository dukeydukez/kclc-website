"use client";

// Mark Final and Reopen, for plan approvers outside the ministry. Final is set
// from the latest snapshot, never the draft, and only after the confirmation.
// Reopening needs a reason, which goes to the audit log.
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { finalizePlan, reopenPlan } from "@/lib/portal/plans/actions";
import { Control } from "../calendar/FormControls";
import { Alert, Button } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

export const FINAL_CONFIRM = "The Board and the pastor have agreed this plan. Mark it Final? It will be locked.";
export const NO_REASON = "Say why it’s being reopened.";
export const FINAL_HEADING = "Pastor’s sign-off";
export const FINAL_LOCKS = "Marking it Final locks the plan. You can reopen it later.";
/** "1 comment is still open.", "3 comments are still open." */
export const stillOpen = (n: number) => (n === 1 ? "1 comment is still open." : `${n} comments are still open.`);

export function FinalPanel({
  ministryId,
  snapshotId,
  canFinalize,
  canReopen,
  openComments = 0,
}: {
  ministryId: string;
  snapshotId: string | null;
  canFinalize: boolean;
  canReopen: boolean;
  /** Unresolved top-level comments on the plan, said before Mark Final. */
  openComments?: number;
}) {
  const { readOnly, firstName } = useViewAs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();

  if (!(canFinalize && snapshotId) && !canReopen) return null;

  const run = (action: () => Promise<ActionResult>) => {
    if (readOnly) return;
    startTransition(async () => {
      setResult(null);
      const out = await action();
      setResult(out);
      if (out.ok) router.refresh();
    });
  };

  const markFinal = () => {
    if (!snapshotId || !window.confirm(FINAL_CONFIRM)) return;
    run(() => finalizePlan({ ministryId, snapshotId }));
  };

  const reopen = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = reason.trim();
    setReasonError(text ? undefined : NO_REASON);
    if (!text) {
      document.getElementById("reopen-reason")?.focus();
      return;
    }
    run(() => reopenPlan({ ministryId, reason: text }));
  };

  return (
    <section aria-labelledby="plan-final" className="flex flex-col gap-3 rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5">
      <h2 id="plan-final" className="font-[family-name:var(--font-display)] text-xl text-navy">
        {FINAL_HEADING}
      </h2>
      <ReadOnlyNote firstName={firstName} className="" />
      {canFinalize && snapshotId ? (
        <div className="flex flex-col items-start gap-3">
          <p className="max-w-[56ch] text-sm text-pretty text-darktext">
            {FINAL_LOCKS}
            {openComments > 0 ? <span className="font-semibold text-burgundy"> {stillOpen(openComments)}</span> : null}
          </p>
          <Button disabled={pending || readOnly} onClick={markFinal}>
            Mark Final
          </Button>
        </div>
      ) : null}
      {canReopen ? (
        <form onSubmit={reopen} noValidate className="flex flex-col gap-3">
          <Control id="reopen-reason" label="Why is it being reopened?" error={reasonError}>
            {(p) => (
              <textarea
                {...p}
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
                className={`${p.className} min-h-24 w-full resize-y field-sizing-content`}
              />
            )}
          </Control>
          <div>
            <Button type="submit" variant="secondary" disabled={pending || readOnly}>
              Reopen plan
            </Button>
          </div>
        </form>
      ) : null}
      {result && !result.ok ? <Alert>{result.error}</Alert> : null}
      {result?.ok ? (
        <p role="status" className="text-sm font-semibold text-navy">
          {result.message}
        </p>
      ) : null}
    </section>
  );
}
