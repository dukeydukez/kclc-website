import { type MonthExport, runningEvents } from "@/lib/portal/calendar/month-export";
import { type CellLine, cellLines, headFits, printText, rowBudgets } from "@/lib/portal/calendar/print-layout";
import { GridMarks } from "./PrintTags";

const WEEKDAYS = [
  ["Sun", "Sunday"],
  ["Mon", "Monday"],
  ["Tue", "Tuesday"],
  ["Wed", "Wednesday"],
  ["Thu", "Thursday"],
  ["Fri", "Friday"],
  ["Sat", "Saturday"],
] as const;

const CELL = "border border-navy/40 p-0 align-top";

/**
 * The marks, the bold time and the title's first word stay on one line when
 * they fit beside the numeral (headFits); otherwise the line may break after
 * the time, never before it. Text always starts beside the numeral.
 */
function Entry({ l, day }: { l: CellLine; day: number }) {
  const [first = "", ...rest] = printText(l.text).split(" ");
  const together = headFits(l, day);
  return (
    <>
      <span className="whitespace-nowrap">
        <GridMarks proposed={l.proposed} leadershipOnly={l.leadershipOnly} />
        {l.time ? <b className="font-bold text-navy">{l.time}</b> : null}
        {together ? `${l.time ? " " : ""}${first}` : null}
      </span>
      {together ? (rest.length > 0 ? ` ${rest.join(" ")}` : null) : `${l.time ? " " : ""}${[first, ...rest].join(" ")}`}
      {l.sub ? <span className="block text-[#444]">{printText(l.sub)}</span> : null}
    </>
  );
}

/**
 * Page 1: the month as a Sunday-first grid. Rows take the height their
 * busiest day needs (rowBudgets shares out page 1's lines), so a week that
 * only holds the month's last days stays short. Titles are shortened at a
 * word in print-layout, never clipped mid-word here. Days outside the month stay blank; Sundays carry a tint.
 */
export function PrintMonthGrid({ exp }: { exp: MonthExport }) {
  const budgets = rowBudgets(exp, runningEvents(exp).length);
  return (
    <table
      aria-label={exp.label}
      className="w-full table-fixed border-collapse bg-white text-[0.8125rem] leading-tight text-darktext print:text-[9pt] print:leading-[1.15]"
    >
      <thead>
        <tr>
          {WEEKDAYS.map(([short, long]) => (
            <th
              key={short}
              scope="col"
              className="border border-navy/40 bg-offwhite py-0.5 text-center text-[0.6875rem] font-semibold uppercase tracking-label text-navy print:text-[8pt]"
            >
              <abbr title={long} className="no-underline">
                {short}
              </abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {exp.weeks.map((week, w) => (
          <tr key={week[0].date}>
            {week.map((day, i) =>
              day.inMonth ? (
                <td key={day.date} className={`${CELL} ${i === 0 ? "border-l-2 border-l-navy bg-offwhite" : ""}`}>
                  <div className="print-cell-body flow-root min-h-14 p-1">
                    <p className="float-right -mt-0.5 ml-1 font-[family-name:var(--font-display)] text-[1.75rem] font-semibold leading-none text-navy print:text-[28pt]">
                      {day.day}
                    </p>
                    <ul className="space-y-0.5 print:space-y-px">
                      {cellLines(exp, day.date, budgets[w]).map((l) => (
                        <li key={l.key} className={`[overflow-wrap:anywhere] ${l.proposed ? "italic" : ""} ${l.more ? "font-semibold text-burgundy" : ""}`}>
                          <Entry l={l} day={day.day} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </td>
              ) : (
                <td key={day.date} className="border border-navy/20" />
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
