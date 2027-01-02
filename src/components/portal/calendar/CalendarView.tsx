"use client";

import { useMemo, useState } from "react";
import type { CalendarBirthday, MonthScreen } from "@/lib/portal/calendar/screen";
import { type CalendarItem, dayLabel, filterItems } from "@/lib/portal/calendar/view";
import { EmptyState } from "../ui";
import { BirthdayList } from "./BirthdayChip";
import { CalendarFilters, activeFilterCount } from "./CalendarFilters";
import { useCalendarFilters } from "./CalendarFiltersContext";
import { EventRows } from "./EventList";
import { MonthGrid, birthdayCount } from "./MonthGrid";

function byDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const map = new Map<string, CalendarItem[]>();
  for (const item of items) {
    for (const day of item.dayKeys) map.set(day, [...(map.get(day) ?? []), item]);
  }
  return map;
}

function birthdaysByDay(birthdays: readonly CalendarBirthday[]): Map<string, CalendarBirthday[]> {
  const map = new Map<string, CalendarBirthday[]>();
  for (const b of birthdays) map.set(b.date, [...(map.get(b.date) ?? []), b]);
  return map;
}

/** Birthdays, then events: a day with only birthdays isn't empty. */
function DayContents({ items, birthdays }: { items: CalendarItem[]; birthdays: CalendarBirthday[] }) {
  return (
    <div className="space-y-3">
      {birthdays.length > 0 ? <BirthdayList titles={birthdays} /> : null}
      {items.length > 0 ? <EventRows items={items} /> : null}
    </div>
  );
}

function firstSelected(screen: MonthScreen): string {
  const days = screen.weeks.flat();
  return (days.find((d) => d.isToday && d.inMonth) ?? days.find((d) => d.inMonth) ?? days[0]).date;
}

function DayPanel({
  date,
  items,
  birthdays,
  blackout,
}: {
  date: string;
  items: CalendarItem[];
  birthdays: CalendarBirthday[];
  blackout?: string;
}) {
  return (
    <section aria-labelledby="day-heading" className="mt-6 border-t border-silver/70 pt-5">
      <h2 id="day-heading" className="font-[family-name:var(--font-display)] text-xl text-navy">
        {dayLabel(date)}
      </h2>
      {blackout ? (
        <p className="mt-2 text-sm font-semibold text-burgundy">Reserved for {blackout}. No other events can be proposed.</p>
      ) : null}
      <div className="mt-3">
        {items.length === 0 && birthdays.length === 0 ? (
          <EmptyState title="Nothing on this day" />
        ) : (
          <DayContents items={items} birthdays={birthdays} />
        )}
      </div>
    </section>
  );
}

/** What a screen reader hears when a day is chosen: the date, the counts, and whether it's reserved. */
function daySummary(date: string, count: number, birthdays: number, blackout?: string): string {
  const events = count === 0 ? "no events" : count === 1 ? "1 event" : `${count} events`;
  const people = birthdayCount(birthdays);
  return `${dayLabel(date)}: ${events}${people ? `, ${people}` : ""}${blackout ? `. Reserved for ${blackout}` : ""}`;
}

function Agenda({
  screen,
  items,
  birthdays,
  filtered,
}: {
  screen: MonthScreen;
  items: CalendarItem[];
  birthdays: Map<string, CalendarBirthday[]>;
  filtered: boolean;
}) {
  const inMonth = items.filter((i) => i.dayKeys.some((d) => d.startsWith(screen.month)));
  const days = [
    ...new Set([
      ...inMonth.flatMap((i) => i.dayKeys.filter((d) => d.startsWith(screen.month))),
      ...[...birthdays.keys()].filter((d) => d.startsWith(screen.month)),
    ]),
  ].sort();
  // Mention filters only when one is on.
  const hint = filtered ? "Try another month or clear the filters." : "Try another month.";
  if (days.length === 0) {
    return <EmptyState title={`Nothing on the calendar in ${screen.label}`}>{hint}</EmptyState>;
  }
  const grouped = byDay(inMonth);
  return (
    <div className="space-y-6">
      {/* Birthdays ignore the filters, so a month can show them with no event left. */}
      {inMonth.length === 0 ? (
        <EmptyState title={filtered ? `No events match in ${screen.label}` : `No events in ${screen.label}`}>{hint}</EmptyState>
      ) : null}
      {days.map((day) => (
        <section key={day} aria-labelledby={`agenda-${day}`}>
          <h2 id={`agenda-${day}`} className="mb-2 border-b border-silver/70 pb-1 text-xs font-semibold uppercase tracking-label text-burgundy">
            {dayLabel(day)}
            {screen.blackouts[day] ? <span className="ml-2 normal-case tracking-normal">· Reserved</span> : null}
          </h2>
          <DayContents items={grouped.get(day) ?? []} birthdays={birthdays.get(day) ?? []} />
        </section>
      ))}
    </div>
  );
}

/** Month grid or agenda with live filters. The server passes every item for the month. */
export function CalendarView({ screen, view }: { screen: MonthScreen; view: "month" | "agenda" }) {
  const [filters, setFilters] = useCalendarFilters();
  const [selected, setSelected] = useState(() => firstSelected(screen));
  const items = useMemo(() => filterItems(screen.items, filters), [screen.items, filters]);
  const grouped = useMemo(() => byDay(items), [items]);
  // Birthdays aren't events: filters and the "shown" count leave them alone.
  const birthdays = useMemo(() => birthdaysByDay(screen.birthdays), [screen.birthdays]);
  const shown = items.length === 1 ? "1 event shown" : `${items.length} events shown`;

  return (
    <div className="space-y-6">
      <CalendarFilters filters={filters} onChange={setFilters} ministries={screen.ministries} locations={screen.locations} />
      {/* The one live region: the count, then (month view) the chosen day, so each change is announced once. */}
      <p className="sr-only" aria-live="polite">
        {view === "month" ? `${shown}. ${daySummary(selected, grouped.get(selected)?.length ?? 0, birthdays.get(selected)?.length ?? 0, screen.blackouts[selected])}` : shown}
      </p>
      {view === "month" ? (
        <div>
          <p id="grid-help" className="mb-3 text-xs text-subtext">
            Choose a day to see its events. Use the arrow keys to move between days.
          </p>
          <MonthGrid
            labelledBy="month-heading"
            weeks={screen.weeks}
            itemsByDay={grouped}
            birthdaysByDay={birthdays}
            blackouts={screen.blackouts}
            selected={selected}
            onSelect={setSelected}
          />
          <DayPanel
            date={selected}
            items={grouped.get(selected) ?? []}
            birthdays={birthdays.get(selected) ?? []}
            blackout={screen.blackouts[selected]}
          />
        </div>
      ) : (
        <Agenda screen={screen} items={items} birthdays={birthdays} filtered={activeFilterCount(filters) > 0} />
      )}
    </div>
  );
}
