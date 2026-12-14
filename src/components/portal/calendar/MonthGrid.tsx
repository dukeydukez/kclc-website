"use client";

import { type KeyboardEvent, useRef } from "react";
import type { CalendarItem, GridDay } from "@/lib/portal/calendar/view";

const WEEKDAYS = [
  ["Sun", "Sunday"],
  ["Mon", "Monday"],
  ["Tue", "Tuesday"],
  ["Wed", "Wednesday"],
  ["Thu", "Thursday"],
  ["Fri", "Friday"],
  ["Sat", "Saturday"],
] as const;

const CHIPS_SHOWN = 3;

type Props = {
  labelledBy: string;
  weeks: GridDay[][];
  itemsByDay: ReadonlyMap<string, CalendarItem[]>;
  blackouts: Record<string, string>;
  selected: string;
  onSelect: (date: string) => void;
};

/** Arrow keys move a day or a week; Home and End go to the week's ends. */
function nextIndex(key: string, index: number, total: number): number | null {
  const col = index % 7;
  const moves: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    ArrowUp: index - 7,
    ArrowDown: index + 7,
    Home: index - col,
    End: index - col + 6,
  };
  const to = moves[key];
  return to === undefined || to < 0 || to >= total ? null : to;
}

function cellLabel(day: GridDay, count: number, blackout: string | undefined): string {
  const events = count === 0 ? "no events" : count === 1 ? "1 event" : `${count} events`;
  return [day.label, day.isToday ? "today" : null, events, blackout ? `reserved: ${blackout}` : null].filter(Boolean).join(", ");
}

/**
 * The month as an ARIA grid. One cell is in the tab order; arrows move between
 * days and select them, and the day's events show in the panel below.
 */
export function MonthGrid({ labelledBy, weeks, itemsByDay, blackouts, selected, onSelect }: Props) {
  const days = weeks.flat();
  const cells = useRef<(HTMLTableCellElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent<HTMLTableCellElement>, index: number) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(days[index].date);
      return;
    }
    const to = nextIndex(e.key, index, days.length);
    if (to === null) return;
    e.preventDefault();
    onSelect(days[to].date);
    cells.current[to]?.focus();
  }

  return (
    <>
      <table role="grid" aria-labelledby={labelledBy} className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            {WEEKDAYS.map(([short, full]) => (
              <th key={short} scope="col" abbr={full} className="pb-2 text-center text-xs font-semibold uppercase tracking-label text-subtext">
                {short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={week[0].date}>
              {week.map((day, d) => {
                const index = w * 7 + d;
                const items = itemsByDay.get(day.date) ?? [];
                const blackout = blackouts[day.date];
                const isSelected = day.date === selected;
                return (
                  <td
                    key={day.date}
                    ref={(el) => {
                      cells.current[index] = el;
                    }}
                    role="gridcell"
                    tabIndex={isSelected ? 0 : -1}
                    aria-selected={isSelected}
                    aria-label={cellLabel(day, items.length, blackout)}
                    onClick={() => onSelect(day.date)}
                    onKeyDown={(e) => onKeyDown(e, index)}
                    className={`h-14 cursor-pointer border border-silver/70 p-1 align-top focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-navy lg:h-28 lg:p-2 ${
                      blackout ? "bg-burgundy/10" : day.inMonth ? "bg-white" : "bg-offwhite"
                    } ${day.inMonth ? "" : "text-subtext"} ${isSelected ? "ring-2 ring-inset ring-gold" : ""} ${blackout ? "border-t-4 border-t-burgundy" : ""}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
                        day.isToday ? "bg-navy text-white" : day.inMonth ? "text-navy" : "text-subtext"
                      }`}
                    >
                      {day.day}
                    </span>
                    {blackout ? (
                      <span aria-hidden="true" className="mt-0.5 hidden text-tab font-semibold uppercase tracking-label text-burgundy lg:block">
                        Reserved
                      </span>
                    ) : null}
                    {/* Phones: one dot per event (up to three). Desktop: the first titles. */}
                    <span aria-hidden="true" className="mt-1 flex gap-1 pl-1 lg:hidden">
                      {items.slice(0, CHIPS_SHOWN).map((i) => (
                        <span key={i.key} className={`h-1.5 w-1.5 rounded-full ${i.status === "proposed" ? "bg-gold" : "bg-navy"}`} />
                      ))}
                    </span>
                    <span aria-hidden="true" className="mt-1 hidden space-y-1 lg:block">
                      {items.slice(0, CHIPS_SHOWN).map((i) => (
                        <span
                          key={i.key}
                          className={`block border-l-2 pl-1.5 text-xs leading-snug text-darktext [overflow-wrap:anywhere] ${
                            i.status === "proposed" ? "border-gold" : "border-navy"
                          }`}
                        >
                          {i.time === "All day" ? "" : `${i.time} `}
                          {i.title}
                        </span>
                      ))}
                      {items.length > CHIPS_SHOWN ? (
                        <span className="block text-xs font-semibold text-burgundy">{items.length - CHIPS_SHOWN} more</span>
                      ) : null}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <PhoneKey />
    </>
  );
}

/** Phones show dots and a bar, not titles: this key says what they mean. */
function PhoneKey() {
  return (
    <ul aria-label="Calendar key" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtext lg:hidden">
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-navy" />
        Approved event
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-gold" />
        Proposed event
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-3 w-4 border-t-4 border-t-burgundy bg-burgundy/10" />
        Reserved date
      </li>
    </ul>
  );
}
