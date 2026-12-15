// The 2027 plan tracker. Leadership sees every active ministry with the status
// counts; a lead sees the ministries they lead. Each status is spelled out in
// words, never shown by colour alone.
import type { PlanStatus } from "@/lib/portal/database.aliases";
import { PLAN_STATUSES, planStatusLabel } from "@/lib/portal/plans/statuses";
import { type PlanBoard as Board, type PlanRow, lastChangeLabel, planSummary } from "@/lib/portal/plans/legacy-view";
import { ThemeLine } from "../ThemeLine";
import { Alert, Badge, EmptyState, buttonClass, pageClass } from "../ui";
import { PlanFileButton, PlanRowEditor } from "./PlanRowEditor";

const TONE: Record<PlanStatus, "neutral" | "burgundy" | "gold" | "navy"> = {
  not_started: "neutral",
  initial: "burgundy",
  revised: "gold",
  final: "navy",
};

export const NO_FOLDER = "Ask an admin to add a folder for this ministry.";

function Summary({ rows }: { rows: PlanRow[] }) {
  const counts = planSummary(rows);
  return (
    <ul aria-label="Plans by status" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {PLAN_STATUSES.map((s) => (
        <li key={s.key} className="rounded-lg bg-white px-4 py-3 shadow-sm ring-1 ring-navy/5">
          <span className="block font-[family-name:var(--font-display)] text-3xl text-navy">{counts[s.key]}</span>
          <span className="text-sm font-semibold text-subtext">{s.label}</span>
        </li>
      ))}
    </ul>
  );
}

function LastChange({ row }: { row: PlanRow }) {
  if (!row.updatedAt) return <>{lastChangeLabel(null)}</>;
  return (
    <>
      Last change {lastChangeLabel(row.updatedAt)}
      {row.updatedByName ? ` by ${row.updatedByName}` : ""}
    </>
  );
}

function PlanItem({ row, preview }: { row: PlanRow; preview?: boolean }) {
  const headingId = `plan-${row.ministryId}`;
  return (
    <li aria-labelledby={headingId} className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h3 id={headingId} className="font-[family-name:var(--font-display)] text-xl text-balance text-navy">
          {row.ministryName}
        </h3>
        <Badge tone={TONE[row.status]}>{planStatusLabel(row.status)}</Badge>
      </div>
      <p className="mt-1 text-sm text-pretty text-subtext">
        <LastChange row={row} />
      </p>
      {/* An editable card shows its file once, as "Open" beside the picker. */}
      {row.editable && row.hasFolder ? null : (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-darktext">
          <span className="font-semibold text-navy">Plan file:</span>
          {row.file ? <PlanFileButton file={row.file} preview={preview} /> : <span className="text-subtext">None yet</span>}
        </div>
      )}
      {!row.hasFolder ? <p className="mt-2 max-w-[56ch] text-sm text-pretty text-burgundy">{NO_FOLDER}</p> : null}
      {row.editable ? <PlanRowEditor row={row} preview={preview} /> : null}
    </li>
  );
}

export function PlanBoard({ board, preview }: { board: Board; preview?: boolean }) {
  const intro = board.canSeeAll
    ? "Where every active ministry’s 2027 plan stands, and the latest file for each."
    : "Set the status as your ministry’s 2027 plan moves, and attach the latest file from the ministry’s folder.";
  return (
    <div className="space-y-6">
      <p className="max-w-[56ch] text-pretty text-subtext">{intro}</p>
      {board.formUrl ? (
        <a href={board.formUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "text-balance")}>
          Open the 2027 planning form
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
      {board.canSeeAll ? <Summary rows={board.rows} /> : null}
      <section aria-labelledby="plan-list">
        <h2 id="plan-list" className="sr-only">
          Ministry plans
        </h2>
        {board.rows.length > 0 ? (
          <ul className="space-y-4">
            {board.rows.map((r) => (
              <PlanItem key={r.ministryId} row={r} preview={preview} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No active ministries have a plan yet." />
        )}
      </section>
    </div>
  );
}

/** The page frame around the board, shared by the real page and the preview. `themeDate` pins the theme line's month. */
export function PlansScreen({ board, error, preview, themeDate }: { board?: Board; error?: string; preview?: boolean; themeDate?: Date }) {
  return (
    <div className={pageClass("4xl")}>
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">2027 planning</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-balance text-navy sm:text-4xl">Ministry plans</h1>
        <ThemeLine date={themeDate} className="mt-1" />
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {board ? <PlanBoard board={board} preview={preview} /> : null}
    </div>
  );
}
