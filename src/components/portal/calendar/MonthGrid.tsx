"use client";

import { type KeyboardEvent, useRef } from "react";
import type { CalendarBirthday } from "@/lib/portal/calendar/screen";
import type { CalendarItem, GridDay } from "@/lib/portal/calendar/view";
import { BirthdayChip, CakeMark } from "./BirthdayChip";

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
  birthdaysByDay: ReadonlyMap<string, CalendarBirthday[]>;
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

/** "1 birthday", "2 birthdays", or null for none. */
export function birthdayCount(count: number): string | null {
  return count === 0 ? null : count === 1 ? "1 birthday" : `${count} birthdays`;
}

export function cellLabel(day: GridDay, items: readonly CalendarItem[], blackout: string | undefined, birthdays = 0): string {
  const count = items.length;
  const events = count === 0 ? "no events" : count === 1 ? "1 event" : `${count} events`;
  const proposed = items.filter((i) => i.status === "proposed").length;
  return [
    day.label,
    day.isToday ? "today" : null,
    events,
    proposed ? `${proposed} proposed` : null,
    birthdayCount(birthdays),
    blackout ? `reserved: ${blackout}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Approved and proposed differ by shape as well as colour: a filled navy dot
 * against a hollow gold-deep ring on phones, a solid navy bar against a dashed
 * gold-deep bar on desktop. Gold-deep is 4.07:1 on white (globals.css).
 */
export const MARKER = {
  approvedDot: "h-2 w-2 rounded-full bg-navy",
  proposedDot: "h-2 w-2 rounded-full border-2 border-gold-deep bg-transparent",
  approvedBar: "border-l-[3px] border-solid border-navy",
  proposedBar: "border-l-[3px] border-dashed border-gold-deep",
} as const;

/** A birthday on a phone: a small navy tile with a gold cake, the size of the event dots' row. */
const BIRTHDAY_TILE = "inline-flex h-3 w-3 items-center justify-center rounded-sm bg-navy text-gold";

/** The chosen day: a 3px navy ring (the cell borders are 1px) and a light gold fill. */
export const SELECTED_CELL = "bg-gold/15 ring-[3px] ring-inset ring-navy";

/**
 * The month as an ARIA grid. One cell is in the tab order; arrows move between
 * days and select them, and the day's events show in the panel below.
 */
export function MonthGrid({ labelledBy, weeks, itemsByDay, birthdaysByDay, blackouts, selected, onSelect }: Props) {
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
                const birthdays = birthdaysByDay.get(day.date) ?? [];
                // Birthdays first, then events, three marks in all.
                const shownBirthdays = birthdays.slice(0, CHIPS_SHOWN);
                const shownItems = items.slice(0, CHIPS_SHOWN - shownBirthdays.length);
                const hidden = birthdays.length + items.length - shownBirthdays.length - shownItems.length;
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
                    aria-label={cellLabel(day, items, blackout, birthdays.length)}
                    onClick={() => onSelect(day.date)}
                    onKeyDown={(e) => onKeyDown(e, index)}
                    className={`h-14 cursor-pointer border border-silver/70 p-1 align-top focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-burgundy lg:h-28 lg:p-2 ${
                      isSelected ? SELECTED_CELL : blackout ? "bg-burgundy/10" : day.inMonth ? "bg-white" : "bg-offwhite"
                    } ${day.inMonth ? "" : "text-subtext"} ${blackout ? "border-t-4 border-t-burgundy" : ""}`}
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
                    {/* Phones: one mark per birthday or event (up to three). Desktop: the first titles. */}
                    <span aria-hidden="true" className="mt-1 flex items-center gap-1 pl-1 lg:hidden">
                      {shownBirthdays.map((b) => (
                        <span key={b.key} className={BIRTHDAY_TILE}>
                          <CakeMark className="h-2.5 w-2.5" />
                        </span>
                      ))}
                      {shownItems.map((i) => (
                        <span key={i.key} className={i.status === "proposed" ? MARKER.proposedDot : MARKER.approvedDot} />
                      ))}
                    </span>
                    <span aria-hidden="true" className="mt-1 hidden space-y-1 lg:block">
                      {shownBirthdays.map((b) => (
                        <span key={b.key} className="block">
                          <BirthdayChip title={b.title} />
                        </span>
                      ))}
                      {shownItems.map((i) => (
                        <span
                          key={i.key}
                          className={`block text-balance pl-1.5 text-xs leading-snug text-darktext [overflow-wrap:anywhere] ${
                            i.status === "proposed" ? MARKER.proposedBar : MARKER.approvedBar
                          }`}
                        >
                          {i.time === "All day" ? "" : `${i.time} `}
                          {i.title}
                        </span>
                      ))}
                      {hidden > 0 ? <span className="block text-xs font-semibold text-burgundy">{hidden} more</span> : null}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <CalendarKey />
    </>
  );
}

/** What the markers mean: dots on phones, bars on desktop. */
function CalendarKey() {
  return (
    <ul aria-label="Calendar key" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtext">
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className={`${MARKER.approvedDot} lg:hidden`} />
        <span aria-hidden="true" className={`hidden h-3.5 lg:block ${MARKER.approvedBar}`} />
        Approved event
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className={`${MARKER.proposedDot} lg:hidden`} />
        <span aria-hidden="true" className={`hidden h-3.5 lg:block ${MARKER.proposedBar}`} />
        Proposed event
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className={BIRTHDAY_TILE}>
          <CakeMark className="h-2.5 w-2.5" />
        </span>
        Staff birthday
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-3 w-4 border-t-4 border-t-burgundy bg-burgundy/10" />
        Reserved date
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className={`h-3 w-4 ${SELECTED_CELL}`} />
        Chosen day
      </li>
    </ul>
  );
}
