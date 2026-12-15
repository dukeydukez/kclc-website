// The 2027 plan board: the plan dates, then one row per planning ministry with
// its round and review state, last submitted date, open comments, budget total
// and a Late marker, each in words. Admins at aal2 also get "Enter from Word
// form" on the plans they can enter. Who sees which rows is the loader's call.
import Link from "next/link";
import { formatDay } from "@/lib/portal/files/view";
import { formatDollars } from "@/lib/portal/plans/money";
import { type PlanBoard as Board, type PlanBoardRow, openCommentsLabel, planPath } from "@/lib/portal/plans/view";
import { ThemeLine } from "../ThemeLine";
import { Alert, Badge, EmptyState, pageClass } from "../ui";

const LINK =
  "inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function PlanItem({ row }: { row: PlanBoardRow }) {
  const headingId = `plan-${row.ministryId}`;
  return (
    <li aria-labelledby={headingId} className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h3 id={headingId} className="font-[family-name:var(--font-display)] text-xl text-balance text-navy">
          <Link href={planPath(row.ministryId)} className="inline-flex min-h-11 items-center underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy">
            {row.name}
          </Link>
        </h3>
        <span className="flex flex-wrap gap-2">
          <Badge tone={row.round === "final" ? "navy" : "neutral"}>{row.label}</Badge>
          {row.late ? <Badge tone="burgundy">Late</Badge> : null}
        </span>
      </div>
      <p className="mt-1 text-sm text-pretty text-subtext">
        {row.lastSubmittedAt ? `Last submitted ${formatDay(row.lastSubmittedAt)}` : "Not submitted yet"}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-darktext">
        <span>{openCommentsLabel(row.openComments)}</span>
        {row.budgetCents !== null ? <span>{`Budget ${formatDollars(row.budgetCents)}`}</span> : null}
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
