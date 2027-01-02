import { NextResponse } from "next/server";
import { loadMonthExport } from "@/lib/portal/calendar/load";
import { exportQuery, monthIcs, monthIcsFilename, parseExportFilters, parseExportMonth, parseExportView } from "@/lib/portal/calendar/month-export";
import { getPortalViewStatus } from "@/lib/portal/view-as/viewer";

// One calendar month as a .ics download, filtered like the month screen.
// Read as the signed-in person, so RLS decides which events it holds.
// A malformed month is a 404 rather than a quiet fall-back to another month.
// Refused while a Super Admin views as someone: a file leaves the portal, and
// viewing as someone is for looking, not taking copies of their calendar.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE } });

export async function GET(request: Request) {
  const url = new URL(request.url);
  const months = url.searchParams.getAll("month");
  const now = new Date();
  const month = parseExportMonth(months.length > 1 ? months : (months[0] ?? undefined), now);
  if (!month) return text("Not found", 404);
  const params = Object.fromEntries(url.searchParams);
  const filters = parseExportFilters(params);
  const view = await getPortalViewStatus();
  if (view.kind === "ok" && view.state.viewingAs) return text("Downloads are off while viewing as someone.", 403);
  const load = await loadMonthExport(month, filters, now);
  if (load.kind === "signed_out") {
    // Back to the same month, tab and filters once signed in.
    const next = encodeURIComponent(`/portal/calendar?${exportQuery(month, filters, parseExportView(params.view))}`);
    return NextResponse.redirect(new URL(`/portal/sign-in?next=${next}`, request.url), 303);
  }
  if (load.kind === "not_found" || load.kind === "forbidden") return text("Not found", 404);
  if (load.kind === "error") return text("Unavailable", 503);
  return new NextResponse(monthIcs(load.data, now), {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${monthIcsFilename(month)}"`,
      ...NO_STORE,
    },
  });
}
