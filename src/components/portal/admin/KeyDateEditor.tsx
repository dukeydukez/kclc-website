"use client";

import { useState } from "react";
import { createKeyDate, deleteKeyDate, updateKeyDate } from "@/lib/portal/admin/content-actions";
import type { KeyDateEntry } from "@/lib/portal/admin/load";
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { INPUT, PRIMARY, SECONDARY, formatDay } from "./format";
import { useAdminRun } from "./useAdminRun";
import { useViewAs } from "../view-as/ViewAsContext";

/** One key date as an editable table row, or (without `entry`) the add row. */
export function KeyDateRow({ entry }: { entry?: KeyDateEntry }) {
  // The editor's table has no room for a note per row: the banner says read-only, the buttons go dim.
  const { readOnly } = useViewAs();
  const key = entry?.id ?? "new";
  const [date, setDate] = useState(entry?.date ?? "");
  const [label, setLabel] = useState(entry?.label ?? "");
  const [isBlackout, setBlackout] = useState(entry?.isBlackout ?? false);
  const { result, pending, run } = useAdminRun();

  const save = () =>
    entry
      ? run(() => updateKeyDate({ id: entry.id, date, label, isBlackout }))
      : run(() => createKeyDate({ date, label, isBlackout }), () => {
          setDate("");
          setLabel("");
          setBlackout(false);
        });

  return (
    <tr className="border-t border-silver align-top">
      <td className="py-2 pr-3">
        <label htmlFor={`kd-date-${key}`} className="sr-only">Date</label>
        <input id={`kd-date-${key}`} type="date" className={INPUT} value={date} onChange={(e) => setDate(e.target.value)} />
        {entry ? <span className="mt-1 block text-xs text-subtext">{formatDay(entry.date)}</span> : null}
      </td>
      <td className="py-2 pr-3">
        <label htmlFor={`kd-label-${key}`} className="sr-only">Label</label>
        <input id={`kd-label-${key}`} className={`${INPUT} w-full`} maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
        <FormMessage result={result} />
      </td>
      <td className="py-2 pr-3">
        {/* The whole 44px row is the label, like the portal's shared checkbox. */}
        <label htmlFor={`kd-block-${key}`} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-darktext">
          <input
            id={`kd-block-${key}`}
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
            checked={isBlackout}
            onChange={(e) => setBlackout(e.target.checked)}
          />
          <span>No events</span>
        </label>
      </td>
      <td className="space-x-2 py-2">
        <button type="button" className={entry ? SECONDARY : PRIMARY} disabled={pending || readOnly} onClick={save}>
          {entry ? "Save" : "Add"}
        </button>
        {entry ? (
          <ActionButton label="Delete" tone="danger" confirm={`Delete ${entry.label}?`} action={() => deleteKeyDate(entry.id)} />
        ) : null}
      </td>
    </tr>
  );
}
