import { notFound } from "next/navigation";
import { LibraryScreen } from "@/components/portal/files/LibraryScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { parseQuery } from "@/lib/portal/files/view";
import { previewLibrary } from "./fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function FilesPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const error = params.state === "error";
  // ?date=2027-03-15 renders the theme line as of that day (noon, Toronto).
  const date = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? new Date(`${params.date}T12:00:00-05:00`) : undefined;
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} currentPath="/portal/files">
      <LibraryScreen
        basePath="/portal/preview/files"
        themeDate={date && !Number.isNaN(date.getTime()) ? date : undefined}
        data={error ? undefined : previewLibrary(parseQuery(params.q))}
        error={error ? "We couldn’t load the file library. Please refresh or try again later." : undefined}
      />
    </PortalShell>
  );
}
