import { notFound } from "next/navigation";
import { EventDetailView } from "@/components/portal/calendar/EventDetailView";
import { PortalShell } from "@/components/portal/PortalShell";
import { previewDetail } from "../fixtures";

// Dev-only fixture of one proposed event, seen by leadership.
export const dynamic = "force-dynamic";

export default function EventPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <PortalShell isAdmin currentPath="/portal/calendar">
      <EventDetailView detail={previewDetail()} editHref="/portal/preview/calendar/new" />
    </PortalShell>
  );
}
