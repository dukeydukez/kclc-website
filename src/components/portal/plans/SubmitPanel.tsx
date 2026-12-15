"use client";

// The submit panel: what's still to answer, as links that jump to each
// question, and the submit button for whoever submits: the ministry lead, or
// an admin entering the plan from its Word form. Other members see who submits
// instead of a button.
import type { PlanStatus } from "@/lib/portal/database.aliases";
import type { MissingAnswer } from "@/lib/portal/plans/readiness";
import { Alert, buttonClass } from "../ui";
import { fieldDomId } from "./fields/controls";

export const LEAD_ONLY = "Your ministry lead submits the plan.";
export const MISSING_HEADING = "Still to answer before you submit";

export const submitLabel = (round: PlanStatus) => (round === "not_started" ? "Submit Initial plan" : "Submit Revised plan");

export function SubmitPanel({
  round,
  submitter,
  canSubmit,
  missing,
  pending,
  error,
  message,
  onJump,
  onSubmit,
}: {
  round: PlanStatus;
  /** The viewer submits this plan: its lead, or an admin entering it. */
  submitter: boolean;
  canSubmit: boolean;
  missing: readonly MissingAnswer[];
  pending: boolean;
  error?: string;
  message?: string;
  onJump: (answer: MissingAnswer) => void;
  onSubmit: () => void;
}) {
  return (
    <section aria-labelledby="plan-submit" className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5">
      <h2 id="plan-submit" className="font-[family-name:var(--font-display)] text-xl text-navy">
        Submit
      </h2>
      {missing.length > 0 ? (
        <div className="mt-3">
          <h3 className="text-sm font-semibold text-navy">{MISSING_HEADING}</h3>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {missing.map((m) => (
              <li key={m.questionId}>
                <a
                  href={`#${fieldDomId(m.questionId)}`}
                  className="text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
                  onClick={(e) => {
                    e.preventDefault();
                    onJump(m);
                  }}
                >
                  {m.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mt-4 flex flex-col gap-2">
        {submitter ? (
          <button type="button" className={buttonClass("primary")} disabled={pending || !canSubmit || missing.length > 0} onClick={onSubmit}>
            {submitLabel(round)}
          </button>
        ) : (
          <p className="text-sm text-subtext">{LEAD_ONLY}</p>
        )}
        {error ? <Alert>{error}</Alert> : null}
        {message ? (
          <p role="status" className="text-sm font-semibold text-navy">
            {message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
