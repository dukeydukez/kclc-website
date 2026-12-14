// Shared primitives for signed-in portal screens. Brand tokens only; motion is
// limited to transform and opacity.
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Variant = "primary" | "secondary" | "quiet";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-navy text-white hover:bg-navy-light",
  secondary: "border border-navy bg-white text-navy hover:bg-offwhite",
  quiet: "text-burgundy underline-offset-4 hover:underline",
};

function buttonClass(variant: Variant, extra = ""): string {
  const shape = variant === "quiet" ? "px-1 py-2" : "rounded px-4 py-2.5";
  return `inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold disabled:opacity-60 ${shape} ${VARIANTS[variant]} ${FOCUS} ${extra}`.trim();
}

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "secondary",
  className = "",
  children,
}: {
  href: string;
  variant?: Variant;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, className)}>
      {children}
    </Link>
  );
}

/** A titled white panel. `id` labels the section for screen readers. */
export function Card({
  id,
  title,
  eyebrow,
  action,
  className = "",
  children,
}: {
  id: string;
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7 ${className}`.trim()}>
      <header className="mb-5 flex items-end justify-between gap-4 border-b border-silver/70 pb-3">
        <div>
          {eyebrow ? <p className="text-xs font-semibold uppercase tracking-[0.18em] text-burgundy">{eyebrow}</p> : null}
          <h2 id={id} className="font-[family-name:var(--font-display)] text-xl text-navy">
            {title}
          </h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

type Tone = "gold" | "burgundy" | "navy" | "neutral";

const TONES: Record<Tone, string> = {
  gold: "bg-gold/20 text-navy ring-gold/60",
  burgundy: "bg-burgundy/10 text-burgundy ring-burgundy/30",
  navy: "bg-navy text-white ring-navy",
  neutral: "bg-offwhite text-subtext ring-silver",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone]}`}>
      {children}
    </span>
  );
}

/** A labelled control with an optional hint. */
export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-navy">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-subtext">{hint}</p> : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-silver bg-offwhite/60 px-4 py-6 text-center">
      <p className="font-semibold text-navy">{title}</p>
      {children ? <div className="mt-1 text-sm text-subtext">{children}</div> : null}
    </div>
  );
}

/** A refusal or load failure, announced to screen readers. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
      {children}
    </p>
  );
}
