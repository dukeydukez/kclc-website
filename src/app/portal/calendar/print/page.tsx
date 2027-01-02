import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PrintCalendar } from "@/components/portal/calendar/print/PrintCalendar";
import { Alert, pageClass } from "@/components/portal/ui";
import { loadMonthExport } from "@/lib/portal/calendar/load";
import { exportQuery, parseExportFilters, parseExportMonth, parseExportView } from "@/lib/portal/calendar/month-export";
import { TORONTO } from "@/lib/portal/calendar/zone";
import "./print.css";

// The month to print or save as PDF through the browser. Read as the signed-in
// person (RLS decides what's on it), filtered like the month screen.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PRINTED_ON = new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, month: "long", day: "numeric", year: "numeric" });
const MONTH_LABEL = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const LOAD_ERROR = "We couldn’t load this month for printing. Please refresh or try again later.";

/** The tab title, which browsers also offer as the PDF's file name: "KCLC Staff Calendar, January 2027". */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const month = parseExportMonth((await searchParams).month, new Date());
  const title = month ? `KCLC Staff Calendar, ${MONTH_LABEL.format(new Date(`${month}-01T12:00:00Z`))}` : "KCLC Staff Calendar";
  return { title: { absolute: title }, robots: { index: false, follow: false } };
}

export default async function PrintCalendarPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const now = new Date();
  const month = parseExportMonth(params.month, now);
  // A malformed month is a 404, never a quiet switch to another month.
  if (!month) notFound();
  const filters = parseExportFilters(params);
  const view = parseExportView(params.view);
  const load = await loadMonthExport(month, filters, now);
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`/portal/calendar/print?${exportQuery(month, filters, view)}`)}`);
  if (load.kind !== "ok") {
    return (
      <div className={pageClass()}>
        <Alert>{LOAD_ERROR}</Alert>
      </div>
    );
  }
  return <PrintCalendar exp={load.data} printedOn={PRINTED_ON.format(now)} backHref={`/portal/calendar?${exportQuery(month, filters, view)}`} />;
}
