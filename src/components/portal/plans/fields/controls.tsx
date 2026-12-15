"use client";

// The plan form's basic controls. Every control has a label tied to it, help
// through aria-describedby (the shared Field does this), and the portal's
// navy focus outline. Long answers grow with their text instead of scrolling
// inside a fixed box.
import type { ReactNode } from "react";
import { Field } from "../../ui";
import { INPUT } from "../../admin/format";

/** A DOM id for a question or part: `goal2.measure` → `q-goal2-measure`. The missing list links here. */
export const fieldDomId = (questionId: string) => `q-${questionId.replace(/\./g, "-")}`;

export const LONG = `${INPUT} min-h-24 w-full resize-y field-sizing-content`;
const SHORT = `${INPUT} w-full`;

type Common = { id: string; label: string; help?: string };

export function TextControl({ id, label, help, value, onChange }: Common & { value: string | undefined; onChange: (v: string) => void }) {
  return (
    <Field label={label} htmlFor={id} hint={help}>
      <input id={id} className={SHORT} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function LongControl({ id, label, help, value, onChange }: Common & { value: string | undefined; onChange: (v: string) => void }) {
  return (
    <Field label={label} htmlFor={id} hint={help}>
      <textarea id={id} className={LONG} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function DateControl({ id, label, help, value, onChange }: Common & { value: string | undefined; onChange: (v: string) => void }) {
  return (
    <Field label={label} htmlFor={id} hint={help}>
      <input id={id} type="date" className={`${INPUT} w-fit`} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** A dropdown with a blank first option, for choices inside a list item. */
export function SelectControl({
  id,
  label,
  help,
  value,
  choices,
  onChange,
}: Common & { value: string; choices: readonly { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <Field label={label} htmlFor={id} hint={help}>
      <select id={id} className={`${INPUT} w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Group({ id, label, help, children }: Common & { children: ReactNode }) {
  const helpId = `${id}-hint`;
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={help ? helpId : undefined} className="flex flex-col gap-1">
      <legend className="mb-1 text-xs font-semibold text-navy">{label}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-1">{children}</div>
      {help ? (
        <p id={helpId} className="max-w-[56ch] text-xs text-subtext">
          {help}
        </p>
      ) : null}
    </fieldset>
  );
}

const CHECK = "h-5 w-5 accent-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** One answer from a short list, as radio buttons. */
export function ChoiceControl({
  id,
  label,
  help,
  value,
  choices,
  onChange,
}: Common & { value: string | undefined; choices: readonly string[]; onChange: (v: string) => void }) {
  return (
    <Group id={id} label={label} help={help}>
      {choices.map((choice) => (
        <label key={choice} className="flex min-h-11 items-center gap-2 text-sm text-darktext">
          <input type="radio" name={id} className={CHECK} checked={value === choice} onChange={() => onChange(choice)} />
          {choice}
        </label>
      ))}
    </Group>
  );
}

/** Any number of answers from a short list, as checkboxes. */
export function MultiControl({
  id,
  label,
  help,
  value,
  choices,
  onChange,
}: Common & { value: readonly string[] | undefined; choices: readonly string[]; onChange: (v: string[]) => void }) {
  const picked = value ?? [];
  return (
    <Group id={id} label={label} help={help}>
      {choices.map((choice) => (
        <label key={choice} className="flex min-h-11 items-center gap-2 text-sm text-darktext">
          <input
            type="checkbox"
            className={CHECK}
            checked={picked.includes(choice)}
            onChange={(e) => onChange(e.target.checked ? choices.filter((c) => c === choice || picked.includes(c)) : picked.filter((c) => c !== choice))}
          />
          {choice}
        </label>
      ))}
    </Group>
  );
}

export function ConfirmControl({ id, label, value, onChange }: Common & { value: boolean | undefined; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-navy">
      <input id={id} type="checkbox" className={CHECK} checked={value === true} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
