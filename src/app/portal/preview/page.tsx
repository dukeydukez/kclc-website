import { notFound } from "next/navigation";
import { HomeView } from "@/components/portal/home/HomeView";
import { PortalShell } from "@/components/portal/PortalShell";
import { previewHome } from "./fixtures";
import { PREVIEW_VIEWER } from "./viewer";

// Dev-only fixture screen for screenshots and design review. The proxy lets it
// through only under `next dev`; production returns 404 here as well.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PortalPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = params.state === "empty" ? "empty" : "full";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal">
      <HomeView data={previewHome(state)} />
    </PortalShell>
  );
}
