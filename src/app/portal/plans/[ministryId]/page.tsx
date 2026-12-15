import { notFound, redirect } from "next/navigation";
import { PlanEditor } from "@/components/portal/plans/PlanEditor";
import { PlanReaderPlaceholder } from "@/components/portal/plans/PlanReaderPlaceholder";
import { Alert, pageClass } from "@/components/portal/ui";
import { loadPlanDetail } from "@/lib/portal/plans/detail";

export const dynamic = "force-dynamic";

const LOAD_ERROR = "We couldn’t load this plan. Please refresh or try again later.";

/** One ministry's 2027 plan. Members who write it get the editor; everyone else who can see it reads it. */
export default async function PlanPage({ params }: { params: Promise<{ ministryId: string }> }) {
  const { ministryId } = await params;
  const load = await loadPlanDetail(ministryId);
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent(`/portal/plans/${ministryId}`)}`);
  // Unknown and not-visible plans look the same.
  if (load.kind === "not_found") notFound();
  if (load.kind === "error")
    return (
      <div className={pageClass("3xl")}>
        <Alert>{LOAD_ERROR}</Alert>
      </div>
    );
  return load.data.viewer.canEdit ? <PlanEditor plan={load.data} /> : <PlanReaderPlaceholder plan={load.data} />;
}
