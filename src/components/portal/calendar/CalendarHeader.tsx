import Link from "next/link";
import type { ReactNode } from "react";
import type { PriorityCount } from "@/lib/portal/calendar/priorities";
import { themeForMonth } from "@/lib/portal/calendar/themes";
import { themeLabel, YearPriorities } from "../ThemeLine";
import { ButtonLink } from "../ui";
import { ExportMonthMenu } from "./ExportMonthMenu";

export type CalendarTab = "month" | "agenda" | "queue";

const TAB =
  "inline-flex min-h-11 items-center whitespace-nowrap rounded px-3 text-sm sm:px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const NAV =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-line bg-white px-3 text-sm font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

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
  /** This month's events per Manifest priority. Left out outside 2027 and when the month didn't load. */
  priorityCounts?: readonly PriorityCount[];
};

/** Title, the propose action, view tabs and, for month views, the export menu and month navigation. */
export function CalendarHeader({ basePath, tab, month, monthLabel, prev, next, leadership, queueCount, proposeHref, priorityCounts }: Props) {
  const href = (view: CalendarTab, m = month) => `${basePath}?view=${view}&month=${m}`;
  const count = queueCount ? ` (${queueCount})` : "";
  const theme = tab === "queue" ? null : themeForMonth(month);
  const tabs: { key: CalendarTab; label: ReactNode }[] = [
    { key: "month", label: "Month" },
    { key: "agenda", label: "Agenda" },
    ...(leadership
      ? [
          {
            key: "queue" as const,
            // Phones get the short label so the three tabs stay on one row.
            label: (
              <>
                <span className="sm:hidden">{`Approvals${count}`}</span>
                <span className="hidden sm:inline">{`Waiting for approval${count}`}</span>
              </>
            ),
          },
        ]
      : []),
  ];
  return (
    <header className="mb-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff calendar</p>
          <h1 id="month-heading" className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">
            {tab === "queue" ? "Waiting for approval" : monthLabel}
          </h1>
          {/* The month's theme from the home page's data, and the year's three priorities. */}
          {theme ? <p className="mt-1 font-semibold text-burgundy">{themeLabel(theme)}</p> : null}
          {tab === "queue" ? null : (
            <div className="mt-2">
              <YearPriorities counts={priorityCounts} />
            </div>
          )}
        </div>
        <ButtonLink href={proposeHref} variant="primary">
          Propose an event
        </ButtonLink>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Calendar views">
          <ul className="flex max-w-full flex-nowrap gap-1 overflow-x-auto rounded-md bg-white p-1 ring-1 ring-navy/10">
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
          <div className="flex flex-wrap items-center gap-2">
            <ExportMonthMenu month={month} view={tab} />
            <nav aria-label="Months" className="flex items-center gap-2">
              <Link href={href(tab, prev.month)} className={NAV} aria-label={`Previous month, ${prev.label}`}>
                <span aria-hidden="true">←</span>
              </Link>
              <Link href={href(tab, next.month)} className={NAV} aria-label={`Next month, ${next.label}`}>
                <span aria-hidden="true">→</span>
              </Link>
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
