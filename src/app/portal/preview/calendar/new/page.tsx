import { notFound } from "next/navigation";
import { EventFormPage } from "@/components/portal/calendar/EventFormPage";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_WARNINGS, previewFormSetup } from "../fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only. ?state=warnings shows the clash warning and a blackout refusal.
// ?as=leadership shows a leadership viewer's form, with Public chosen.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function NewEventPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const warnings = params.state === "warnings";
  const leadership = params.as === "leadership";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/calendar">
      <EventFormPage
        key={leadership ? "leadership" : "lead"}
        setup={previewFormSetup(warnings || leadership, leadership ? "leadership" : "lead")}
        preview={warnings ? PREVIEW_WARNINGS : {}}
      />
    </PortalShell>
  );
}
