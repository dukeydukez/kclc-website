import type { ReactNode } from "react";

export const inputClass =
  "mt-1.5 w-full rounded-lg border border-silver/60 bg-white px-4 py-3 text-base text-darktext outline-none transition-colors focus:border-gold focus:ring-2 focus:ring-gold/20 sm:text-sm";

export function Section({ step, title, hint, children }: { step: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-2xl border border-silver/40 bg-white p-6 sm:p-8">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-baseline gap-3">
        <span className="font-display text-sm font-bold text-burgundy">{String(step).padStart(2, "0")}</span>
        <h2 className="font-display text-xl font-bold text-navy sm:text-2xl">{title}</h2>
      </div>
      {hint && <p className="mt-2 text-sm text-subtext">{hint}</p>}
      <div className="mt-6 space-y-5">{children}</div>
    </fieldset>
  );
}

export function Field({
  id,
  label,
  optional,
  error,
  help,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  error?: string;
  help?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-navy">
        {label} {optional && <span className="font-normal text-subtext">(optional)</span>}
      </label>
      {children}
      {help && !error && <div className="mt-1.5 text-xs text-subtext">{help}</div>}
      <FieldError message={error} />
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1.5 text-sm font-medium text-burgundy">
      {message}
    </p>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  description: string;
}

export function ChoiceCards<T extends string>({
  name,
  options,
  value,
  onChange,
  multiple = false,
  selected = [],
}: {
  name: string;
  options: readonly ChoiceOption<T>[];
  value?: T | null;
  onChange: (value: T) => void;
  multiple?: boolean;
  selected?: readonly T[];
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role={multiple ? "group" : "radiogroup"}>
      {options.map((opt) => {
        const active = multiple ? selected.includes(opt.value) : value === opt.value;
        return (
          <label
            key={opt.value}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
              active ? "border-gold bg-gold/5" : "border-silver/60 hover:border-gold/50"
            }`}
          >
            <input
              type={multiple ? "checkbox" : "radio"}
              name={name}
              value={opt.value}
              checked={active}
              onChange={() => onChange(opt.value)}
              className="mt-1 h-4 w-4 shrink-0 accent-[#C99E1A]"
            />
            <span>
              <span className="block text-sm font-semibold text-navy">{opt.label}</span>
              <span className="mt-0.5 block text-xs text-subtext">{opt.description}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
