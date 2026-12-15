import { notFound, redirect } from "next/navigation";
import { PlansScreen } from "@/components/portal/plans/PlanBoard";
import { loadLegacyPlanBoard } from "@/lib/portal/plans/legacy-load";

export const dynamic = "force-dynamic";

const LOAD_ERROR = "We couldn’t load the plans. Please refresh or try again later.";

/** Leadership and ministry leads only; anyone else gets a 404, as the Plans tab is hidden from them. */
export default async function PlansPage() {
  const load = await loadLegacyPlanBoard();
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent("/portal/plans")}`);
  if (load.kind === "not_found") notFound();
  return <PlansScreen board={load.kind === "ok" ? load.data : undefined} error={load.kind === "ok" ? undefined : LOAD_ERROR} />;
}
