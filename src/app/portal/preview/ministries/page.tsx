import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { MinistryScreen } from "@/components/portal/updates/MinistryScreen";
import { previewMinistry } from "../updates/fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
export const dynamic = "force-dynamic";

export default async function MinistryPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <PortalShell isAdmin={false} currentPath="/portal/updates">
      <MinistryScreen updatesPath="/portal/preview/updates" filesPath="/portal/preview/files" data={previewMinistry()} />
    </PortalShell>
  );
}
