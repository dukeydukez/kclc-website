import type { ExportEvent } from "@/lib/portal/calendar/month-export";
import { printText } from "@/lib/portal/calendar/print-layout";
import { GridMarks } from "./PrintTags";

/** Multi-day all-day events, once each with their dates, instead of in every cell they cover. */
export function RunningBand({ events }: { events: readonly ExportEvent[] }) {
  if (events.length === 0) return null;
  return (
    <section aria-labelledby="print-running-heading" className="mb-2 text-[0.8125rem] leading-snug print:text-[9pt]">
      <h2 id="print-running-heading" className="text-[0.6875rem] font-semibold uppercase tracking-label text-burgundy print:text-[8pt]">
        Running this month
      </h2>
      <ul className="columns-1 gap-6 sm:columns-2 print:columns-3">
        {events.map((e) => (
          <li key={e.key} className={`break-inside-avoid ${e.status === "proposed" ? "italic" : ""}`}>
            <span className="font-semibold text-navy">
              <GridMarks proposed={e.status === "proposed"} leadershipOnly={e.leadershipOnly} />
              {printText(e.title)}
            </span>
            {` · ${e.span}`}
          </li>
        ))}
      </ul>
    </section>
  );
}
