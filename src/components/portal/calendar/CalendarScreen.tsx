import { countPriorities } from "@/lib/portal/calendar/priorities";
import type { MonthScreen, QueueEntry } from "@/lib/portal/calendar/screen";
import { themeForMonth } from "@/lib/portal/calendar/themes";
import { monthLabel, shiftMonth } from "@/lib/portal/calendar/view";
import type { NewEvents } from "@/lib/portal/seen/sections";
import { Alert, pageClass } from "../ui";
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
};

const neighbour = (month: string, by: number) => {
  const m = shiftMonth(month, by);
  return { month: m, label: monthLabel(m) };
};

/** The calendar page body, shared by the live page and the dev preview. */
export function CalendarScreen({ basePath, proposeHref, tab, month, leadership, queueCount, screen, queue, error, newEvents }: Props) {
  return (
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
  );
}

export function parseTab(value: string | string[] | undefined): CalendarTab {
  return value === "agenda" || value === "queue" ? value : "month";
}
