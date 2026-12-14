import type { ReactNode } from "react";

export const INPUT =
  "min-h-11 w-full rounded border bg-white px-3 py-2 text-darktext focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

export type ControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/**
 * A labelled control. The hint and the error are tied to the control with
 * aria-describedby, and the error sets aria-invalid.
 */
export function Control({
  id,
  label,
  optional,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: (props: ControlProps & { className: string }) => ReactNode;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-navy">
        {label}
        {optional ? <span className="font-normal text-subtext"> (optional)</span> : null}
      </label>
      {hint ? (
        <p id={hintId} className="mb-1 max-w-[56ch] text-xs text-subtext">
          {hint}
        </p>
      ) : null}
      {children({
        id,
        "aria-describedby": describedBy,
        ...(error ? { "aria-invalid": true as const } : {}),
        className: `${INPUT} ${error ? "border-burgundy" : "border-line"}`,
      })}
      {error ? (
        <p id={errorId} className="mt-1 text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FieldGroup({ legend, hint, error, id, children }: { legend: string; hint?: string; error?: string; id: string; children: ReactNode }) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <fieldset id={id} aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined} className="min-w-0">
      <legend className="mb-1 text-sm font-semibold text-navy">{legend}</legend>
      {hint ? (
        <p id={hintId} className="mb-2 max-w-[56ch] text-xs text-subtext">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        <p id={errorId} className="mt-1 text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** A checkbox or radio with a 44 px tall hit area. */
export function Choice({ type, name, value, label, defaultChecked, onChange }: {
  type: "checkbox" | "radio";
  name: string;
  value: string;
  label: string;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  const id = `${name}-${value}`;
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-1 text-sm text-darktext hover:bg-offwhite">
      <input
        id={id}
        type={type}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="h-5 w-5 shrink-0 accent-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      />
      {label}
    </label>
  );
}
