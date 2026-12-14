import { notFound } from "next/navigation";
import { EventFormPage } from "@/components/portal/calendar/EventFormPage";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_WARNINGS, previewFormSetup } from "../fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only. ?state=warnings shows the clash warning and a blackout refusal.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function NewEventPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const warnings = (await searchParams).state === "warnings";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/calendar">
      <EventFormPage setup={previewFormSetup(warnings)} preview={warnings ? PREVIEW_WARNINGS : {}} />
    </PortalShell>
  );
}
