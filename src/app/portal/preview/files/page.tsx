import { notFound } from "next/navigation";
import { LibraryScreen } from "@/components/portal/files/LibraryScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { parseQuery } from "@/lib/portal/files/view";
import { previewLibrary } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function FilesPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const error = params.state === "error";
  return (
    <PortalShell isAdmin currentPath="/portal/files">
      <LibraryScreen
        basePath="/portal/preview/files"
        data={error ? undefined : previewLibrary(parseQuery(params.q))}
        error={error ? "We couldn’t load the file library. Please refresh or try again later." : undefined}
      />
    </PortalShell>
  );
}
