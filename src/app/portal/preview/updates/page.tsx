import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { UpdatesScreen } from "@/components/portal/updates/UpdatesScreen";
import { parseChannel } from "@/lib/portal/updates/view";
import { previewFeed } from "./fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?ministry=<slug>|church-wide, ?state=empty | error.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function UpdatesPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const error = params.state === "error";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/updates">
      <UpdatesScreen
        basePath="/portal/preview/updates"
        data={error ? undefined : previewFeed(parseChannel(params.ministry), params.state === "empty")}
        error={error ? "We couldn’t load updates. Please refresh or try again later." : undefined}
      />
    </PortalShell>
  );
}
