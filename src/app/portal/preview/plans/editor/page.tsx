import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { type EditorState, previewEditorPlan } from "../detail-fixtures";
import { PreviewPlanEditor } from "./PreviewPlanEditor";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=blank | budget | restore | stale | entering | leadonly | conflict | revising
// (default blank). The restore and stale offers read a device copy from this
// browser's storage, which the capture script seeds. The editor's save and
// submit are stubs: conflict answers the conflict line on the first change.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const STATES: readonly EditorState[] = ["blank", "budget", "restore", "stale", "entering", "leadonly", "conflict", "revising"];

export default async function PlanEditorPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const raw = (await searchParams).state;
  const state = STATES.find((s) => s === raw) ?? "blank";
  const { plan, entering, conflict } = previewEditorPlan(state);
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/plans">
      <PreviewPlanEditor plan={plan} entering={entering} conflict={conflict} />
    </PortalShell>
  );
}
