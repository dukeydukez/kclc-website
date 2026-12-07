import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

export const inputClass = `mt-1.5 w-full rounded-lg border bg-white px-4 py-3 text-base text-darktext outline-none transition-colors sm:text-sm ${focusRing}`;
const okBorder = "border-line focus:border-navy";
const errorBorder = "border-burgundy border-2";

export const errorId = (id: string) => `${id}-error`;

export function Section({ id, step, title, hint, children }: { id?: string; step: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset id={id} className="scroll-mt-32 rounded-2xl border border-silver/60 bg-white p-6 sm:p-8">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-baseline gap-3">
        <span aria-hidden="true" className="font-display text-sm font-bold text-burgundy">{String(step).padStart(2, "0")}</span>
        <h2 className="font-display text-xl font-bold text-navy sm:text-2xl">{title}</h2>
      </div>
      {hint && <p className="mt-2 max-w-[60ch] text-sm text-subtext">{hint}</p>}
      <div className="mt-6 space-y-5">{children}</div>
    </fieldset>
  );
}

type ControlProps = { className?: string; "aria-invalid"?: boolean; "aria-describedby"?: string };

/** Labels a single input/select/textarea and wires its error state for screen readers. */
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
  let wired = false;
  const controls = Children.map(children, (child) => {
    if (wired || !isValidElement(child) || !["input", "select", "textarea"].includes(child.type as string)) return child;
    wired = true;
    const el = child as ReactElement<ControlProps>;
    return cloneElement(el, {
      className: `${el.props.className ?? ""} ${error ? errorBorder : okBorder}`,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": error ? errorId(id) : help ? `${id}-help` : undefined,
    });
  });

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-navy">
        {label} {optional && <span className="font-normal text-subtext">(optional)</span>}
      </label>
      {controls}
      {help && !error && <div id={`${id}-help`} className="mt-1.5 max-w-[60ch] text-xs text-subtext">{help}</div>}
      <FieldError id={errorId(id)} message={error} />
    </div>
  );
}

export function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-sm font-medium text-burgundy">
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
  error,
}: {
  name: string;
  options: readonly ChoiceOption<T>[];
  value?: T | null;
  onChange: (value: T) => void;
  multiple?: boolean;
  selected?: readonly T[];
  error?: string;
}) {
  const columns = options.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2";
  return (
    <div>
      <div
        id={name}
        tabIndex={-1}
        className={`grid scroll-mt-32 grid-cols-1 gap-3 outline-none ${columns}`}
        role={multiple ? "group" : "radiogroup"}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId(name) : undefined}
      >
        {options.map((opt) => {
          const active = multiple ? selected.includes(opt.value) : value === opt.value;
          return (
            <label
              key={opt.value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-navy ${
                active ? "border-navy bg-gold/10" : error ? "border-burgundy" : "border-line hover:border-navy"
              }`}
            >
              <input
                type={multiple ? "checkbox" : "radio"}
                name={name}
                value={opt.value}
                checked={active}
                onChange={() => onChange(opt.value)}
                className="mt-1 h-4 w-4 shrink-0 accent-navy"
              />
              <span>
                <span className="block text-sm font-semibold text-navy">{opt.label}</span>
                <span className="mt-0.5 block text-xs text-subtext">{opt.description}</span>
              </span>
            </label>
          );
        })}
      </div>
      <FieldError id={errorId(name)} message={error} />
    </div>
  );
}
