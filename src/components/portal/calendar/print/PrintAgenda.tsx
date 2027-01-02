import { type ExportEvent, type MonthExport, agendaDays } from "@/lib/portal/calendar/month-export";
import { type NoteLine, isBirthdayTitle, printNotes, printText } from "@/lib/portal/calendar/print-layout";
import { PrintTags } from "./PrintTags";

function Notes({ lines }: { lines: readonly NoteLine[] }) {
  if (lines.length === 0) return null;
  return (
    <p className="mt-1 whitespace-pre-line text-pretty text-darktext [overflow-wrap:anywhere]">
      {lines.map((l, i) => (
        <span key={i}>
          {i > 0 ? "\n" : ""}
          {l.label ? <b className="font-bold">{printText(l.label)}: </b> : null}
          {l.text}
        </span>
      ))}
    </p>
  );
}

function Event({ e, notes }: { e: ExportEvent; notes: readonly NoteLine[] }) {
  return (
    <article className="print-keep flex gap-4 border-b border-silver py-2 text-sm print:gap-3 print:py-1 print:text-[9pt] print:leading-snug">
      <p className="w-44 shrink-0 font-semibold text-burgundy print:w-24">{e.range}</p>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-navy [overflow-wrap:anywhere]">
          <span className={e.status === "proposed" ? "italic" : undefined}>{printText(e.title)}</span>
          <PrintTags event={e} />
        </p>
        {isBirthdayTitle(e.title) ? null : (
          <p className="text-[#444]">
            {printText(e.ministryName)}
            {e.locationName ? ` · ${printText(e.locationName)}` : ""}
          </p>
        )}
        <Notes lines={notes} />
      </div>
    </article>
  );
}

/** The pages after the grid: each day, then every event with its time, place, ministry and notes. */
export function PrintAgenda({ exp }: { exp: MonthExport }) {
  const days = agendaDays(exp);
  const { common, byKey, source } = printNotes(exp.events);
  return (
    <section aria-labelledby="print-agenda-heading" className="print-agenda mt-10">
      <h2 id="print-agenda-heading" className="font-[family-name:var(--font-display)] text-2xl text-navy print:text-xl">
        Day by day
      </h2>
      {source ? <p className="mt-1 text-xs text-[#444] print:text-[8pt]">Source: {source}</p> : null}
      {common.length > 0 ? (
        <section aria-label="Notes for the month" className="mt-2 mb-4 border-l-2 border-gold pl-3 text-sm text-pretty text-darktext print:text-[9pt]">
          <p className="font-semibold text-navy">For the whole month</p>
          <ul className="list-disc pl-4">
            {common.map((n) => (
              <li key={`${n.label ?? ""}|${n.text}`}>
                {n.label ? <span className="font-semibold">{printText(n.label)}: </span> : null}
                {n.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {days.length === 0 ? <p className="mt-3 text-sm text-subtext">Nothing on the calendar in {exp.label}.</p> : null}
      {/* Two columns on paper. A day stays whole in one column (print.css .print-day) unless it's taller than a column; then its heading still keeps its first event. */}
      <div className="print-agenda-columns print:columns-2 print:gap-8">
        {days.map((day) => {
          const [first, ...rest] = day.events;
          return (
            <section key={day.date} aria-labelledby={`print-${day.date}`} className="print-day mt-5 print:mt-0 print:pb-3">
              <div className="print-keep">
                <h3 id={`print-${day.date}`} className="border-b-2 border-navy pb-1 text-sm font-semibold uppercase tracking-label text-burgundy print:text-[9pt]">
                  {day.label}
                </h3>
                {day.birthdays.map((b) => (
                  <p key={b.key} className="mt-2 text-sm text-darktext print:mt-1 print:text-[9pt]">
                    <span className="font-semibold">Birthday:</span> {printText(b.title)}
                  </p>
                ))}
                {first ? <Event e={first} notes={byKey.get(first.key) ?? []} /> : null}
              </div>
              {rest.map((e) => (
                <Event key={e.key} e={e} notes={byKey.get(e.key) ?? []} />
              ))}
            </section>
          );
        })}
      </div>
    </section>
  );
}
