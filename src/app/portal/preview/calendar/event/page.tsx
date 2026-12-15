import { notFound } from "next/navigation";
import { EventDetailView } from "@/components/portal/calendar/EventDetailView";
import { PortalShell } from "@/components/portal/PortalShell";
import { previewDetail } from "../fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture of one proposed event, seen by leadership; ?kind=repeating shows a confirmed weekly one.
export const dynamic = "force-dynamic";

export default async function EventPreviewPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { kind } = await searchParams;
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/calendar">
      <EventDetailView detail={previewDetail(kind === "repeating" ? "repeating" : "proposed")} editHref="/portal/preview/calendar/new" />
    </PortalShell>
  );
}
