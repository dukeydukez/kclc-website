// The 2027 plan board: the plan dates, then one row per planning ministry with
// its status in plain words, a bar of sections done, last submitted date, open comments, budget total
// and a Late marker, each in words. Admins at aal2 also get "Enter from Word
// form" on the plans they can enter. Who sees which rows is the loader's call.
import Link from "next/link";
import { formatDay } from "@/lib/portal/files/view";
import { formatDollars } from "@/lib/portal/plans/money";
import { DRAFT_LABEL, type PlanBoard as Board, type PlanBoardRow, openCommentsLabel, planPath } from "@/lib/portal/plans/view";
import { ThemeLine } from "../ThemeLine";
import { Alert, Badge, EmptyState, RING, pageClass } from "../ui";

const LINK = `inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4 hover:text-burgundy ${RING} focus-visible:outline-navy`;

/** "2 and 4 to 10": the section numbers not yet done, as ranges, for the screen-reader value. */
function sectionsLeft(sections: readonly boolean[]): { count: number; text: string } {
  const left = sections.flatMap((isDone, i) => (isDone ? [] : [i + 1]));
  const runs: string[] = [];
  for (let i = 0; i < left.length; ) {
    let j = i;
    while (j + 1 < left.length && left[j + 1] === left[j] + 1) j++;
    runs.push(j > i ? `${left[i]} to ${left[j]}` : `${left[i]}`);
    i = j + 1;
  }
  const text = runs.length > 1 ? `${runs.slice(0, -1).join(", ")} and ${runs[runs.length - 1]}` : (runs[0] ?? "");
  return { count: left.length, text };
}

/**
 * One segment per section of Patrick's form, lit navy when that section is done;
 * empty segments keep a navy outline so they show on the white card. The count in
 * words sits beneath, semibold until the plan is complete.
 */
function PlanProgress({ name, done, total, sections }: { name: string; done: number; total: number; sections: readonly boolean[] }) {
  const words = `${done} of ${total} sections done`;
  // The segments show which sections are left; say the same to a screen reader.
  const left = sectionsLeft(sections);
  const spoken = done === 0 || left.count === 0 ? words : `${words}. Still to do: section${left.count > 1 ? "s" : ""} ${left.text}.`;
  return (
    <div className="mt-3 max-w-md">
      <div
        role="progressbar"
        aria-label={`${name} plan progress`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={spoken}
        className="flex gap-0.5"
      >
        {sections.map((isDone, i) => (
          <div
            key={i}
            data-done={isDone}
            className={`h-2.5 flex-1 rounded-sm ${isDone ? "bg-navy" : "bg-navy/10 ring-1 ring-inset ring-navy"}`}
          />
        ))}
      </div>
      {/* The bar already says this to a screen reader. */}
      <p aria-hidden="true" className={`mt-1 text-sm ${done < total ? "font-semibold text-navy" : "text-darktext"}`}>
        {words}
      </p>
    </div>
  );
}

function pillTone(row: PlanBoardRow): "final" | "gold" | "neutral" {
  if (row.round === "final") return "final";
  if (row.label === DRAFT_LABEL) return "gold";
  return "neutral";
}

function submittedLine(row: PlanBoardRow): string {
  if (row.lastSubmittedAt) return `Last submitted ${formatDay(row.lastSubmittedAt)}`;
  if (row.draftSavedAt) return `Draft saved ${formatDay(row.draftSavedAt)}, not submitted yet`;
  return "Not submitted yet";
}

function PlanItem({ row }: { row: PlanBoardRow }) {
  const headingId = `plan-${row.ministryId}`;
  return (
    <li aria-labelledby={headingId} className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 sm:p-6">
      {/* The pill comes first so it sits on its own row above the name on phones; from sm it moves to the right. */}
      <div className="flex flex-col items-start gap-y-1 sm:flex-row-reverse sm:justify-between sm:gap-x-4">
        <span className="flex flex-wrap gap-2 sm:pt-2.5">
          <Badge tone={pillTone(row)}>{row.label}</Badge>
          {row.late ? <Badge tone="burgundy">Late</Badge> : null}
        </span>
        <h3 id={headingId} className="font-[family-name:var(--font-display)] text-xl text-balance text-navy">
          <Link href={planPath(row.ministryId)} className={`inline-flex min-h-11 items-center underline-offset-4 hover:text-burgundy hover:underline ${RING} focus-visible:outline-navy`}>
            {row.name}
          </Link>
        </h3>
      </div>
      <PlanProgress name={row.name} {...row.progress} />
      <p className="mt-1 text-sm text-pretty text-subtext">{submittedLine(row)}</p>
      <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-darktext">
        <span>{openCommentsLabel(row.openComments)}</span>
        <span>{row.budgetCents == null ? "No budget yet" : row.budgetCents === 0 ? "No budget" : `Budget ${formatDollars(row.budgetCents)}`}</span>
      </p>
      {row.canEnter ? (
        <Link href={`${planPath(row.ministryId)}?mode=enter`} className={LINK}>
          Enter from Word form<span className="sr-only">: {row.name}</span>
        </Link>
      ) : null}
    </li>
  );
}

export function PlanBoard({ board }: { board: Board }) {
  return (
    <div className="space-y-6">
      <section aria-labelledby="plan-dates" className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 sm:p-6">
        <h2 id="plan-dates" className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">
          Dates
        </h2>
        <ul aria-label="Plan dates" className="mt-2 space-y-1 text-darktext">
          {board.dates.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="plan-list">
        <h2 id="plan-list" className="sr-only">
          Ministry plans
        </h2>
        {board.rows.length > 0 ? (
          <ul aria-label="Ministry plans" className="space-y-4">
            {board.rows.map((r) => (
              <PlanItem key={r.ministryId} row={r} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No ministries write a 2027 plan yet." />
        )}
      </section>
    </div>
  );
}

/** The page frame around the board, shared by the real page and the preview. `themeDate` pins the theme line's month. */
export function PlansScreen({ board, error, themeDate }: { board?: Board; error?: string; themeDate?: Date }) {
  return (
    <div className={pageClass("4xl")}>
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">2027 planning</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-balance text-navy sm:text-4xl">2027 ministry plans</h1>
        <ThemeLine date={themeDate} className="mt-1" />
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {board ? <PlanBoard board={board} /> : null}
    </div>
  );
}
