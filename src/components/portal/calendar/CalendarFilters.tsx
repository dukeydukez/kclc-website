"use client";

import { useState } from "react";
import { SUPPORT_TEAMS, SUPPORT_TEAM_LABELS } from "@/lib/portal/calendar/schema";
import { type CalendarFilters as Filters, CHURCH_WIDE_FILTER } from "@/lib/portal/calendar/view";
import type { Option } from "@/lib/portal/calendar/screen";

export const SELECT_CLASS =
  "min-h-11 w-full rounded border border-line bg-white px-3 py-2 text-sm text-darktext focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = {
  filters: Filters;
  onChange: (next: Filters) => void;
  ministries: Option[];
  locations: Option[];
};

function FilterSelect({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-navy">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS}>
        {children}
      </select>
    </div>
  );
}

/** How many filters are set; the disclosure button shows it. */
export function activeFilterCount(filters: Filters): number {
  return Object.values(filters).filter(Boolean).length;
}

/**
 * Ministry, location, support team and status. Changes apply at once, in the browser.
 * Below lg the four selects sit behind one Filters button, so the month grid
 * reaches the first screen on a phone; from lg they always show.
 */
export function CalendarFilters({ filters, onChange, ministries, locations }: Props) {
  const [open, setOpen] = useState(false);
  const set = (key: keyof Filters) => (value: string) => onChange({ ...filters, [key]: value || undefined });
  const count = activeFilterCount(filters);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="calendar-filters"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-2 rounded border border-navy bg-white px-4 text-sm font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy lg:hidden"
      >
        Filters
        {count > 0 ? (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-navy px-1.5 text-xs text-white">
            {count}
            <span className="sr-only"> active</span>
          </span>
        ) : null}
        <span aria-hidden="true" className={`text-xs transition-transform duration-200 ease-standard ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      <fieldset id="calendar-filters" className={`${open ? "mt-3 grid" : "hidden"} grid-cols-1 gap-3 sm:grid-cols-2 lg:mt-0 lg:grid lg:grid-cols-4`}>
        <legend className="sr-only">Filter the calendar</legend>
        <FilterSelect id="filter-ministry" label="Ministry" value={filters.ministryId ?? ""} onChange={set("ministryId")}>
          <option value="">All ministries</option>
          <option value={CHURCH_WIDE_FILTER}>Church-wide</option>
          {ministries.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect id="filter-location" label="Location" value={filters.locationId ?? ""} onChange={set("locationId")}>
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect id="filter-team" label="Support team" value={filters.supportTeam ?? ""} onChange={set("supportTeam")}>
          <option value="">Any support</option>
          {SUPPORT_TEAMS.map((t) => (
            <option key={t} value={t}>
              {SUPPORT_TEAM_LABELS[t]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect id="filter-status" label="Status" value={filters.status ?? ""} onChange={set("status")}>
          <option value="">Proposed and confirmed</option>
          <option value="proposed">Proposed</option>
          <option value="confirmed">Confirmed</option>
          <option value="declined">Declined</option>
        </FilterSelect>
        {count > 0 ? (
          <div className="sm:col-span-2 lg:col-span-4">
            <button
              type="button"
              onClick={() => onChange({})}
              className="min-h-11 px-1 text-sm font-semibold text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
            >
              Clear filters
            </button>
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}
