"use client";

// Q56–Q58 as budget lines: item, linked month, linked date or activity, cost in
// dollars, funding source and the Word form's lower-cost alternative. The total (Q57) is worked out as the lead types.
import { useRef, useState } from "react";
import { FUNDING_SOURCES, budgetTotalCents, type BudgetLine } from "@/lib/portal/plans/content";
import { formatDollars, parseDollars } from "@/lib/portal/plans/money";
import { BUDGET_LINE_FIELDS } from "@/lib/portal/plans/questions";
import { INPUT, SECONDARY } from "../../admin/format";
import { Field } from "../../ui";
import { SelectControl, TextControl, fieldDomId } from "./controls";

export const BUDGET_NOTE = "Listing a cost here doesn’t mean it’s approved.";

const MONTH_CHOICES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
].map((label, i) => ({ value: String(i + 1), label }));
const SOURCE_CHOICES = FUNDING_SOURCES.map((s) => ({ value: s, label: s }));

const fieldLabel = (key: keyof BudgetLine) => BUDGET_LINE_FIELDS.find((f) => f.key === key)?.label ?? key;

/** The cost as typed. A valid amount is stored as cents; anything else shows the money error and stores nothing. */
function MoneyControl({ id, costCents, onChange }: { id: string; costCents: number | undefined; onChange: (cents: number | undefined) => void }) {
  const [typed, setTyped] = useState(costCents === undefined ? "" : formatDollars(costCents));
  const parsed = typed.trim() === "" ? null : parseDollars(typed);
  const errorId = `${id}-error`;
  const invalid = parsed !== null && !parsed.ok;
  return (
    <Field label={fieldLabel("costCents")} htmlFor={id}>
      <input
        id={id}
        inputMode="decimal"
        className={`${INPUT} w-full`}
        value={typed}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(e) => {
          const next = e.target.value;
          setTyped(next);
          const result = next.trim() === "" ? null : parseDollars(next);
          onChange(result && result.ok ? result.cents : undefined);
        }}
      />
      {invalid ? (
        <p id={errorId} className="text-xs font-semibold text-burgundy">
          {parsed.error}
        </p>
      ) : null}
    </Field>
  );
}

export function BudgetLinesField({
  id,
  label,
  help,
  lines,
  onChange,
}: {
  id: string;
  label: string;
  help?: string;
  lines: readonly BudgetLine[];
  onChange: (lines: BudgetLine[]) => void;
}) {
  // Stable row keys, so removing a line never moves typed text onto its neighbour.
  const nextKey = useRef(lines.length);
  const [keys, setKeys] = useState(() => lines.map((_, i) => i));
  const rowKeys = keys.length === lines.length ? keys : lines.map((_, i) => i);

  const setLine = (index: number, patch: Partial<BudgetLine>) => onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  const add = () => {
    setKeys([...rowKeys, nextKey.current++]);
    onChange([...lines, {}]);
  };
  const remove = (index: number) => {
    setKeys(rowKeys.filter((_, i) => i !== index));
    onChange(lines.filter((_, i) => i !== index));
  };
  const total = budgetTotalCents({ spending: "Yes", budgetLines: [...lines] });

  return (
    <section aria-labelledby={`${id}-label`} className="flex flex-col gap-4">
      <div>
        <h3 id={`${id}-label`} className="text-sm font-semibold text-navy">
          {label}
        </h3>
        <p className="mt-1 max-w-[56ch] rounded border border-gold/60 bg-gold/10 px-3 py-2 text-sm text-darktext">{BUDGET_NOTE}</p>
        {help ? <p className="mt-1 max-w-[56ch] text-xs text-subtext">{help}</p> : null}
      </div>
      {lines.map((line, i) => {
        const base = `${id}.${i}`;
        return (
          <fieldset key={rowKeys[i]} className="grid gap-3 rounded-md border border-silver/70 p-4 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold text-navy">Budget line {i + 1}</legend>
            <TextControl id={fieldDomId(`${base}.item`)} label={fieldLabel("item")} value={line.item} onChange={(v) => setLine(i, { item: v })} />
            <SelectControl
              id={fieldDomId(`${base}.month`)}
              label={fieldLabel("month")}
              value={line.month ? String(line.month) : ""}
              choices={MONTH_CHOICES}
              onChange={(v) => setLine(i, { month: v === "" ? null : Number(v) })}
            />
            <TextControl id={fieldDomId(`${base}.note`)} label={fieldLabel("note")} value={line.note} onChange={(v) => setLine(i, { note: v })} />
            <MoneyControl id={fieldDomId(`${base}.costCents`)} costCents={line.costCents} onChange={(cents) => setLine(i, { costCents: cents })} />
            <SelectControl
              id={fieldDomId(`${base}.source`)}
              label={fieldLabel("source")}
              value={line.source ?? ""}
              choices={SOURCE_CHOICES}
              onChange={(v) => setLine(i, { source: v === "" ? undefined : (v as BudgetLine["source"]) })}
            />
            <TextControl id={fieldDomId(`${base}.lowerCost`)} label={fieldLabel("lowerCost")} value={line.lowerCost} onChange={(v) => setLine(i, { lowerCost: v })} />
            <div className="flex items-end">
              <button type="button" className={SECONDARY} onClick={() => remove(i)}>
                Remove budget line {i + 1}
              </button>
            </div>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button id={fieldDomId(id)} type="button" className={SECONDARY} onClick={add}>
          Add a budget line
        </button>
        <p data-testid="budget-total" aria-live="polite" className="text-sm text-darktext">
          <span className="font-semibold text-navy">Total: </span>
          {formatDollars(total)}
        </p>
      </div>
    </section>
  );
}
