import type { MonthScreen, QueueEntry } from "@/lib/portal/calendar/screen";
import { monthLabel, shiftMonth } from "@/lib/portal/calendar/view";
import { Alert } from "../ui";
import { CalendarHeader, type CalendarTab } from "./CalendarHeader";
import { CalendarView } from "./CalendarView";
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
};

const neighbour = (month: string, by: number) => {
  const m = shiftMonth(month, by);
  return { month: m, label: monthLabel(m) };
};

/** The calendar page body, shared by the live page and the dev preview. */
export function CalendarScreen({ basePath, proposeHref, tab, month, leadership, queueCount, screen, queue, error }: Props) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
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
      />
      {error ? <Alert>{error}</Alert> : null}
      {tab === "queue" && queue ? <QueueList entries={queue} /> : null}
      {tab !== "queue" && screen ? <CalendarView key={`${tab}-${month}`} screen={screen} view={tab} /> : null}
    </main>
  );
}

export function parseTab(value: string | string[] | undefined): CalendarTab {
  return value === "agenda" || value === "queue" ? value : "month";
}
