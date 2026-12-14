import { notFound } from "next/navigation";
import { previewDate } from "@/app/portal/preview/date";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { ChangesScreen } from "@/components/portal/changes/ChangesScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { CHANGES } from "@/lib/portal/changes/entries";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=empty shows no entries, ?date=YYYY-MM-DD pins the theme line's month.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ChangesPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/changes">
      <ChangesScreen entries={params.state === "empty" ? [] : CHANGES} themeDate={previewDate(params.date)} />
    </PortalShell>
  );
}
