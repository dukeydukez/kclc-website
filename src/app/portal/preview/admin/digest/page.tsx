import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { DigestPreview } from "@/components/portal/admin/DigestPreview";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { type DigestPreviewState, previewDigest } from "./fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?as=staff for a staff member's view; ?state=send (default), off, done, unfinished, aal1, test, test-unfinished or empty.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const STATES: DigestPreviewState[] = ["send", "off", "done", "unfinished", "aal1", "test", "test-unfinished", "empty"];

export default async function DigestPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = STATES.find((s) => s === params.state) ?? "send";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title="Weekly digest" current="/portal/admin/digest" load={{ kind: "ok" }}>
        <DigestPreview model={previewDigest(state, params.as === "staff")} basePath="/portal/preview/admin/digest" preview />
      </AdminFrame>
    </PortalShell>
  );
}
