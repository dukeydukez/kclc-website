"use client";

// The 2027 plan dates on the Admin key dates page: three dates, saved together
// through setPlanDates, with the lines every plan page will show beneath them.
import { useState } from "react";
import type { PlanDatesEntry } from "@/lib/portal/admin/load";
import { setPlanDates } from "@/lib/portal/plans/actions";
import { planDatesView } from "@/lib/portal/plans/view";
import { FormMessage } from "../auth/fields";
import { Field } from "./Field";
import { INPUT, PRIMARY } from "./format";
import { useAdminRun } from "./useAdminRun";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

const FIELDS = [
  { key: "initialDue", label: "Initial plans due" },
  { key: "revisedDue", label: "Revised plans due" },
  { key: "boardSignoff", label: "Board sign-off" },
] as const;

/** Blank inputs save as null, which reads "Dates to come from Operations" once all three are clear. */
export function PlanDatesForm({ initial, preview = false }: { initial: PlanDatesEntry; preview?: boolean }) {
  const { readOnly, firstName } = useViewAs();
  const [dates, setDates] = useState({
    initialDue: initial.initialDue ?? "",
    revisedDue: initial.revisedDue ?? "",
    boardSignoff: initial.boardSignoff ?? "",
  });
  const { result, pending, run } = useAdminRun(preview);
  const lines = planDatesView({
    initial_due: dates.initialDue || null,
    revised_due: dates.revisedDue || null,
    board_signoff: dates.boardSignoff || null,
  }).lines;

  const save = () =>
    run(() =>
      setPlanDates({
        initialDue: dates.initialDue || null,
        revisedDue: dates.revisedDue || null,
        boardSignoff: dates.boardSignoff || null,
      }),
    );

  return (
    <div className="space-y-3">
      <FormMessage result={result} />
      <ReadOnlyNote firstName={firstName} className="" />
      <div className="grid gap-3 sm:grid-cols-3">
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label} htmlFor={`plan-${f.key}`}>
            <input
              id={`plan-${f.key}`}
              type="date"
              className={INPUT}
              value={dates[f.key]}
              onChange={(e) => setDates((d) => ({ ...d, [f.key]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      <div>
        <p className="text-xs font-semibold text-navy">Plan pages show</p>
        <ul aria-label="Plan pages show" className="mt-1 space-y-0.5 text-sm text-darktext">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <button type="button" className={PRIMARY} disabled={pending || readOnly} onClick={save}>
        {pending ? "Please wait…" : "Save plan dates"}
      </button>
    </div>
  );
}
