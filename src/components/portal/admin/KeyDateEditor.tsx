"use client";

import { useState } from "react";
import { createKeyDate, deleteKeyDate, updateKeyDate } from "@/lib/portal/admin/content-actions";
import type { KeyDateEntry } from "@/lib/portal/admin/load";
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { INPUT, PRIMARY, SECONDARY, formatDay } from "./format";
import { useAdminRun } from "./useAdminRun";

/** One key date as an editable table row, or (without `entry`) the add row. */
export function KeyDateRow({ entry }: { entry?: KeyDateEntry }) {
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
        <input id={`kd-block-${key}`} type="checkbox" className="h-4 w-4 accent-navy" checked={isBlackout} onChange={(e) => setBlackout(e.target.checked)} />
        <label htmlFor={`kd-block-${key}`} className="ml-2 text-sm">No events</label>
      </td>
      <td className="space-x-2 py-2">
        <button type="button" className={entry ? SECONDARY : PRIMARY} disabled={pending} onClick={save}>
          {entry ? "Save" : "Add"}
        </button>
        {entry ? (
          <ActionButton label="Delete" tone="danger" confirm={`Delete ${entry.label}?`} action={() => deleteKeyDate(entry.id)} />
        ) : null}
      </td>
    </tr>
  );
}
