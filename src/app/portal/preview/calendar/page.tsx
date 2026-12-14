import { notFound } from "next/navigation";
import { CalendarScreen, parseTab } from "@/components/portal/calendar/CalendarScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_MONTH, previewMonth, previewQueue } from "./fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CalendarPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const tab = parseTab((await searchParams).view);
  const queue = previewQueue();
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/calendar">
      <CalendarScreen
        basePath="/portal/preview/calendar"
        proposeHref="/portal/preview/calendar/new"
        tab={tab}
        month={PREVIEW_MONTH}
        leadership
        queueCount={queue.length}
        screen={tab === "queue" ? undefined : previewMonth()}
        queue={tab === "queue" ? queue : undefined}
      />
    </PortalShell>
  );
}
