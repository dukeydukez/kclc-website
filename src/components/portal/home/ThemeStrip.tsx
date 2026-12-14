import { themes2027 } from "@/lib/portal/calendar/themes";

/** The year at a glance: all twelve 2027 themes, this month in gold on navy. */
export function ThemeStrip({ currentMonth }: { currentMonth: string | null }) {
  return (
    <section aria-labelledby="year-heading">
      <h2 id="year-heading" className="sr-only">
        2027 monthly themes
      </h2>
      <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-silver/60 ring-1 ring-navy/5 sm:grid-cols-3 lg:grid-cols-6">
        {themes2027().map((t) => {
          const current = t.month === currentMonth;
          return (
            <li
              key={t.month}
              aria-current={current ? "true" : undefined}
              className={`min-w-0 px-3 py-2.5 ${current ? "bg-navy" : "bg-white"}`}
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
    </section>
  );
}
