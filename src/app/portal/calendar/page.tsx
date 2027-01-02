import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { MarkSeen } from "@/components/portal/seen/MarkSeen";
import { CalendarScreen } from "@/components/portal/calendar/CalendarScreen";
import { RememberView } from "@/components/portal/calendar/RememberView";
import { loadMonth, loadQueue } from "@/lib/portal/calendar/load";
import { parseExportFilters } from "@/lib/portal/calendar/month-export";
import { parseMonth } from "@/lib/portal/calendar/view";
import { CALENDAR_VIEW_COOKIE, chooseCalendarTab, isPhone, rememberableView } from "@/lib/portal/calendar/view-pref";
import { loadNewEvents } from "@/lib/portal/seen/load";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/calendar";
const LOAD_ERROR = "We couldn’t load the calendar. Please refresh or try again later.";

export default async function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const now = new Date();
  const month = parseMonth(typeof params.month === "string" ? params.month : undefined, now);
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  // The link's tab, else this device's last choice, else Agenda on phones (the grid is only dots there).
  const requested = chooseCalendarTab({
    requested: params.view,
    saved: cookieStore.get(CALENDAR_VIEW_COOKIE)?.value,
    phone: isPhone(headerList.get("user-agent"), headerList.get("sec-ch-ua-mobile")),
  });
  // Filters in the link (the way back from an export) start the screen filtered.
  const common = { basePath: BASE, proposeHref: `${BASE}/new`, month, initialFilters: parseExportFilters(params) };

  const queue = await loadQueue(now);
  if (queue.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(BASE)}`);
  const leadership = queue.kind === "ok";
  const queueCount = queue.kind === "ok" ? queue.data.length : undefined;
  const tab = requested === "queue" && !leadership ? "month" : requested;

  if (tab === "queue") {
    const newEvents = queue.kind === "ok" ? await loadNewEvents(now) : undefined;
    return (
      <>
        {queue.kind === "ok" && <MarkSeen section="calendar" />}
        <CalendarScreen {...common} tab="queue" leadership queueCount={queueCount} queue={queue.kind === "ok" ? queue.data : []} newEvents={newEvents} />
      </>
    );
  }
  // Read what's new on the server, before MarkSeen (a client effect) stamps this visit.
  const [screen, newEvents] = await Promise.all([loadMonth(month, now), loadNewEvents(now)]);
  const remember = rememberableView(params.view, tab);
  if (screen.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(BASE)}`);
  return (
    <>
      {screen.kind === "ok" && <MarkSeen section="calendar" />}
      {/* A tab named in the link (a tab, the month arrows, a shared link) is remembered; the phone default alone is not. */}
      {remember ? <RememberView view={remember} /> : null}
      <CalendarScreen
        {...common}
        tab={tab}
        leadership={leadership}
        queueCount={queueCount}
        screen={screen.kind === "ok" ? screen.data : undefined}
        newEvents={screen.kind === "ok" ? newEvents : undefined}
        error={screen.kind === "ok" ? undefined : LOAD_ERROR}
      />
    </>
  );
}
