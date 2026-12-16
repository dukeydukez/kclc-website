import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { MinistryScreen } from "@/components/portal/updates/MinistryScreen";
import { previewMinistry } from "../updates/fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=sensitive adds a locked sensitive folder card ("Needs your code").
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function MinistryPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const sensitive = (await searchParams).state === "sensitive";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/updates">
      <MinistryScreen updatesPath="/portal/preview/updates" filesPath="/portal/preview/files" data={previewMinistry(sensitive)} />
    </PortalShell>
  );
}
