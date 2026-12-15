"use client";

// The submit panel: a count of what's still to answer, the submit button for
// whoever submits (the ministry lead, or an admin entering the plan from its
// Word form; other members see who submits instead), then the open answers
// grouped by section. Each section folds away, holding links that jump to its
// questions, so a blank plan's long list never buries the button.
import type { PlanStatus } from "@/lib/portal/database.aliases";
import { PLAN_SECTIONS } from "@/lib/portal/plans/questions";
import type { MissingAnswer } from "@/lib/portal/plans/readiness";
import { Alert, RING, buttonClass } from "../ui";
import { fieldDomId } from "./fields/controls";

export const LEAD_ONLY = "Your ministry lead submits the plan.";
export const MISSING_HEADING = "Still to answer before you submit";

/** "57 answers to go. Start with section 2." */
export const missingSummary = (count: number, firstSection: number) =>
  `${count} answer${count === 1 ? "" : "s"} to go. Start with section ${firstSection}.`;

const TAP = `inline-flex min-h-11 items-center ${RING} focus-visible:outline-navy`;

/** The open answers by section, in section order. */
function bySection(missing: readonly MissingAnswer[]) {
  return PLAN_SECTIONS.map((s) => ({ section: s, answers: missing.filter((m) => m.section === s.number) })).filter((g) => g.answers.length > 0);
}

export const submitLabel = (round: PlanStatus) => (round === "not_started" ? "Submit initial plan" : "Submit revised plan");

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
  const groups = bySection(missing);
  return (
    <section aria-labelledby="plan-submit" className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5">
      <h2 id="plan-submit" className="font-[family-name:var(--font-display)] text-xl text-navy">
        Submit
      </h2>
      {missing.length > 0 ? <p className="mt-2 text-sm font-semibold text-navy">{missingSummary(missing.length, groups[0].section.number)}</p> : null}
      <div className="mt-4 flex flex-col gap-2">
        {submitter ? (
          <button type="button" className={buttonClass("primary", "self-start")} disabled={pending || !canSubmit || missing.length > 0} onClick={onSubmit}>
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
      {missing.length > 0 ? (
        <div className="mt-5 border-t border-silver/70 pt-4">
          <h3 className="text-sm font-semibold text-navy">{MISSING_HEADING}</h3>
          <ul className="mt-1 flex flex-col text-sm">
            {groups.map(({ section, answers }) => (
              <li key={section.key}>
                <details className="group">
                  <summary className={`${TAP} cursor-pointer list-none items-start gap-2 rounded text-darktext [&::-webkit-details-marker]:hidden`}>
                    <span aria-hidden="true" className="mt-1 text-burgundy transition-transform group-open:rotate-90 motion-reduce:transition-none">
                      ›
                    </span>
                    <span className="flex-1">
                      {section.number}. {section.title} <span className="whitespace-nowrap">· {answers.length} to answer</span>
                    </span>
                  </summary>
                  <ul className="mb-2 flex flex-col border-b border-silver/70 pb-2">
                    {answers.map((m) => (
                      <li key={m.questionId}>
                        <a
                          href={`#${fieldDomId(m.questionId)}`}
                          className={`${TAP} text-burgundy underline underline-offset-4`}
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
                </details>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
