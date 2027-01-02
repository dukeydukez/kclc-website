"use client";

import { type Dispatch, type ReactNode, type SetStateAction, createContext, useContext, useState } from "react";
import type { CalendarFilters } from "@/lib/portal/calendar/view";

type FilterState = readonly [CalendarFilters, Dispatch<SetStateAction<CalendarFilters>>];

const FiltersContext = createContext<FilterState | null>(null);

/** The month screen's filters, shared by the view (which sets them) and the header's export links (which carry them). */
export function CalendarFiltersProvider({ children, initial = {} }: { children: ReactNode; initial?: CalendarFilters }) {
  const state = useState<CalendarFilters>(initial);
  return <FiltersContext.Provider value={state}>{children}</FiltersContext.Provider>;
}

/** The shared filters, or this component's own when no provider is above it. */
export function useCalendarFilters(): FilterState {
  const shared = useContext(FiltersContext);
  const own = useState<CalendarFilters>({});
  return shared ?? own;
}
