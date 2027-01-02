import { countPriorities } from "@/lib/portal/calendar/priorities";
import type { MonthScreen, QueueEntry } from "@/lib/portal/calendar/screen";
import type { CalendarFilters } from "@/lib/portal/calendar/view";
import { themeForMonth } from "@/lib/portal/calendar/themes";
import { monthLabel, shiftMonth } from "@/lib/portal/calendar/view";
import type { NewEvents } from "@/lib/portal/seen/sections";
import { Alert, pageClass } from "../ui";
import { CalendarFiltersProvider } from "./CalendarFiltersContext";
import { CalendarHeader, type CalendarTab } from "./CalendarHeader";
import { CalendarView } from "./CalendarView";
import { NewSinceVisit } from "./NewSinceVisit";
import { QueueList } from "./QueueList";

type Props = {
  basePath: string;
  proposeHref: string;
  tab: CalendarTab;
  month: string;
  leadership: boolean;
  queueCount?: number;
  /** Month and agenda tabs. */
  screen?: MonthScreen;
  /** The approval tab. */
  queue?: QueueEntry[];
  error?: string;
  /** Events added since the last visit, read before the visit is stamped. */
  newEvents?: NewEvents;
  /** Filters named in the link, such as the way back from an export. */
  initialFilters?: CalendarFilters;
};

const neighbour = (month: string, by: number) => {
  const m = shiftMonth(month, by);
  return { month: m, label: monthLabel(m) };
};

/** The calendar page body, shared by the live page and the dev preview. */
export function CalendarScreen({ basePath, proposeHref, tab, month, leadership, queueCount, screen, queue, error, newEvents, initialFilters }: Props) {
  return (
    // Keyed like the view: a new month or tab starts with no filters, as before.
    <CalendarFiltersProvider key={`${tab}-${month}`} initial={initialFilters}>
    <div className={pageClass()}>
      <CalendarHeader
        basePath={basePath}
        tab={tab}
        month={month}
        monthLabel={monthLabel(month)}
        prev={neighbour(month, -1)}
        next={neighbour(month, 1)}
        leadership={leadership}
        queueCount={queueCount}
        proposeHref={proposeHref}
        // Counts only for a 2027 month that loaded: the chips are the 2027 priorities, and a failed load never shows "· 0".
        priorityCounts={screen && themeForMonth(month) ? countPriorities(screen.items, month) : undefined}
      />
      {newEvents ? <NewSinceVisit items={newEvents.items} more={newEvents.more} /> : null}
      {error ? <Alert>{error}</Alert> : null}
      {tab === "queue" && queue ? <QueueList entries={queue} /> : null}
      {tab !== "queue" && screen ? <CalendarView key={`${tab}-${month}`} screen={screen} view={tab} /> : null}
    </div>
    </CalendarFiltersProvider>
  );
}

export function parseTab(value: string | string[] | undefined): CalendarTab {
  return value === "agenda" || value === "queue" ? value : "month";
}
