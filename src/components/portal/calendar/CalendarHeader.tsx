import Link from "next/link";
import { ButtonLink } from "../ui";

export type CalendarTab = "month" | "agenda" | "queue";

const TAB =
  "inline-flex min-h-11 items-center rounded px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const NAV =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-navy/20 bg-white px-3 text-sm font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = {
  basePath: string;
  tab: CalendarTab;
  month: string;
  monthLabel: string;
  prev: { month: string; label: string };
  next: { month: string; label: string };
  leadership: boolean;
  queueCount?: number;
  proposeHref: string;
};

/** Title, the propose action, view tabs and, for month views, month navigation. */
export function CalendarHeader({ basePath, tab, month, monthLabel, prev, next, leadership, queueCount, proposeHref }: Props) {
  const href = (view: CalendarTab, m = month) => `${basePath}?view=${view}&month=${m}`;
  const tabs: { key: CalendarTab; label: string }[] = [
    { key: "month", label: "Month" },
    { key: "agenda", label: "Agenda" },
    ...(leadership ? [{ key: "queue" as const, label: queueCount ? `Waiting for approval (${queueCount})` : "Waiting for approval" }] : []),
  ];
  return (
    <header className="mb-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff calendar</p>
          <h1 id="month-heading" className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">
            {tab === "queue" ? "Waiting for approval" : monthLabel}
          </h1>
        </div>
        <ButtonLink href={proposeHref} variant="primary">
          Propose an event
        </ButtonLink>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Calendar views">
          <ul className="flex flex-wrap gap-1 rounded-md bg-white p-1 ring-1 ring-navy/10">
            {tabs.map((t) => (
              <li key={t.key}>
                <Link
                  href={href(t.key)}
                  aria-current={t.key === tab ? "page" : undefined}
                  className={`${TAB} ${t.key === tab ? "bg-navy text-white" : "text-navy hover:bg-offwhite"}`}
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {tab === "queue" ? null : (
          <nav aria-label="Months" className="flex items-center gap-2">
            <Link href={href(tab, prev.month)} className={NAV} aria-label={`Previous month, ${prev.label}`}>
              <span aria-hidden="true">←</span>
            </Link>
            <Link href={href(tab, next.month)} className={NAV} aria-label={`Next month, ${next.label}`}>
              <span aria-hidden="true">→</span>
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
