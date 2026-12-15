import { notFound, redirect } from "next/navigation";
import { PlanEditor } from "@/components/portal/plans/PlanEditor";
import { PlanReader } from "@/components/portal/plans/PlanReader";
import { Alert, pageClass } from "@/components/portal/ui";
import { loadPlanDetail, planPageView } from "@/lib/portal/plans/detail";

export const dynamic = "force-dynamic";

const LOAD_ERROR = "We couldn’t load this plan. Please refresh or try again later.";

/**
 * One ministry's 2027 plan. Members who write it get the editor, and the
 * submitted plan with ?mode=submitted once there is one; everyone else who can
 * see it reads it. An admin who can enter it from the Word form gets the editor
 * in entry mode only with ?mode=enter.
 */
export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ ministryId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ ministryId }, query] = await Promise.all([params, searchParams]);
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
  const view = planPageView(load.data.viewer, query.mode, load.data.latestSnapshot !== null);
  return view === "read" ? <PlanReader plan={load.data} /> : <PlanEditor plan={load.data} entering={view === "enter"} />;
}
