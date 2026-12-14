"use client";

import { useState } from "react";
import { themes2027 } from "@/lib/portal/calendar/themes";

/** The months a phone shows before "See all 12 months": this one and the next (January and February outside 2027). */
export function phoneMonths(currentMonth: string | null): Set<string> {
  const all = themes2027();
  const at = Math.max(0, all.findIndex((t) => t.month === currentMonth));
  return new Set(all.slice(at, at + 2).map((t) => t.month));
}

/**
 * The year at a glance: all twelve 2027 themes, this month in gold on navy.
 * Below sm only this month and the next show until the disclosure opens, so
 * "This week" reaches the first screen on a phone.
 */
export function ThemeStrip({ currentMonth }: { currentMonth: string | null }) {
  const [open, setOpen] = useState(false);
  const shown = phoneMonths(currentMonth);
  return (
    <section aria-labelledby="year-heading">
      <h2 id="year-heading" className="sr-only">
        2027 monthly themes
      </h2>
      <ol
        id="year-themes"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-silver/60 ring-1 ring-navy/5 sm:grid-cols-3 lg:grid-cols-6"
      >
        {themes2027().map((t) => {
          const current = t.month === currentMonth;
          const phoneHidden = !open && !shown.has(t.month);
          return (
            <li
              key={t.month}
              aria-current={current ? "true" : undefined}
              className={`min-w-0 px-3 py-2.5 ${current ? "bg-navy" : "bg-white"} ${phoneHidden ? "hidden sm:block" : ""}`}
            >
              <span className={`block text-tab font-semibold uppercase tracking-label ${current ? "text-gold" : "text-burgundy"}`}>
                {t.month.slice(0, 3)}
                {current ? <span className="sr-only"> (this month)</span> : null}
              </span>
              <span className={`block text-sm leading-snug [overflow-wrap:anywhere] ${current ? "font-semibold text-gold" : "text-navy"}`}>{t.theme}</span>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="year-themes"
        onClick={() => setOpen((v) => !v)}
        className="mt-1 inline-flex min-h-11 items-center px-1 text-sm font-semibold text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy sm:hidden"
      >
        {open ? "Show fewer months" : "See all 12 months"}
      </button>
    </section>
  );
}
