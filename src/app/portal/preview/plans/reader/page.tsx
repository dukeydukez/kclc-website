import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { PlanReader } from "@/components/portal/plans/PlanReader";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { type ReaderState, previewReaderPlan } from "../detail-fixtures";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=reviewer | revising | entered | final | approver | reopen | aal1 | tabs
// (default reviewer). The reader calls a server action only when someone posts,
// resolves or marks Final, and a screenshot does none of those.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const STATES: readonly ReaderState[] = ["reviewer", "revising", "entered", "final", "approver", "reopen", "aal1", "tabs"];

export default async function PlanReaderPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const raw = (await searchParams).state;
  const state = STATES.find((s) => s === raw) ?? "reviewer";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/plans">
      <PlanReader plan={previewReaderPlan(state)} />
    </PortalShell>
  );
}
