// Shared primitives for signed-in portal screens. Brand tokens only; motion is
// limited to transform and opacity.
import Link from "next/link";
import { type ButtonHTMLAttributes, type ReactElement, type ReactNode, cloneElement, isValidElement } from "react";

/**
 * primary: navy fill on light surfaces. primaryOnDark: gold fill, navy text, for
 * navy surfaces only. White text on gold is never used (1.86:1).
 */
export type ButtonVariant = "primary" | "primaryOnDark" | "secondary" | "quiet";

/** The focus outline width and offset. Add the colour (focus-visible:outline-navy, or gold on navy). */
export const RING = "focus-visible:outline-2 focus-visible:outline-offset-2";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-navy text-white hover:bg-navy-light focus-visible:outline-navy",
  primaryOnDark: "bg-gold text-navy hover:bg-gold-dark focus-visible:outline-gold",
  secondary: "border border-navy bg-white text-navy hover:bg-offwhite focus-visible:outline-navy",
  quiet: "text-burgundy underline-offset-4 hover:underline focus-visible:outline-navy",
};

/**
 * Every portal screen's outer column. One width and one padding, so content
 * starts at the same x on every route (312px at 1440: the 256px sidebar, the
 * centring margin of the 72rem column, then 40px padding). Reading-width
 * screens narrow their children, not the column, so the left edge holds.
 */
export function pageClass(reading?: "3xl" | "4xl"): string {
  const narrow = reading === "3xl" ? " *:max-w-3xl" : reading === "4xl" ? " *:max-w-4xl" : "";
  return `mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12${narrow}`;
}

/** The one source of button styling for the portal, auth forms included. */
export function buttonClass(variant: ButtonVariant, extra = ""): string {
  const shape = variant === "quiet" ? "min-w-11 px-1 py-2" : "rounded px-4 py-2.5";
  return `inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold disabled:opacity-60 ${shape} ${RING} ${VARIANTS[variant]} ${extra}`.trim();
}

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "secondary",
  className = "",
  children,
}: {
  href: string;
  variant?: ButtonVariant;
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
  headerAlign = "end",
  children,
}: {
  id: string;
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  className?: string;
  /** "baseline" lines the title up with text actions beside it. */
  headerAlign?: "end" | "baseline";
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`min-w-0 rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7 ${className}`.trim()}>
      <header className={`mb-5 flex flex-wrap ${headerAlign === "baseline" ? "items-baseline" : "items-end"} justify-between gap-x-4 gap-y-3 border-b border-silver/70 pb-3`}>
        <div>
          {eyebrow ? <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">{eyebrow}</p> : null}
          <h2 id={id} className="font-[family-name:var(--font-display)] text-2xl text-navy">
            {title}
          </h2>
        </div>
        {action ? <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}

type Tone = "gold" | "burgundy" | "navy" | "neutral" | "final";

const TONES: Record<Tone, string> = {
  gold: "bg-gold/20 text-navy ring-gold/60",
  burgundy: "bg-burgundy/10 text-burgundy ring-burgundy/30",
  navy: "bg-navy text-white ring-navy",
  neutral: "bg-offwhite text-subtext ring-silver",
  /** A locked plan: navy with a thin gold rule, so Final reads as an event. */
  final: "bg-navy text-white ring-gold",
};

/** A status or tag pill. `dot` adds a small gold dot before the label (decorative). */
export function Badge({ tone = "neutral", dot = false, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone]}`}>
      {dot ? <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold" /> : null}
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
  const hintId = `${htmlFor}-hint`;
  // The hint is read with the control: append its id to any describedby the control already has.
  const control =
    hint && isValidElement(children)
      ? cloneElement(children as ReactElement<{ "aria-describedby"?: string }>, {
          "aria-describedby": [(children.props as { "aria-describedby"?: string })["aria-describedby"], hintId]
            .filter(Boolean)
            .join(" "),
        })
      : children;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-navy">
        {label}
      </label>
      {control}
      {hint ? (
        <p id={hintId} className="max-w-[56ch] text-xs text-subtext">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-silver bg-offwhite/60 px-4 py-6 text-center">
      <p className="text-balance font-semibold text-navy">{title}</p>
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
