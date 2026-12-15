import { notFound, redirect } from "next/navigation";
import { PlansScreen } from "@/components/portal/plans/PlanBoard";
import { loadPlanBoard } from "@/lib/portal/plans/load";

export const dynamic = "force-dynamic";

const LOAD_ERROR = "We couldn’t load the plans. Please refresh or try again later.";

/**
 * The 2027 plan board for leadership, approvers and admins. A writer in one
 * planning ministry goes straight to their plan; anyone with no plan to see
 * gets a 404, as the Plans tab is hidden from them.
 */
export default async function PlansPage() {
  const load = await loadPlanBoard();
  if (load.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent("/portal/plans")}`);
  if (load.kind === "redirect") redirect(load.to);
  if (load.kind === "not_found") notFound();
  return <PlansScreen board={load.kind === "ok" ? load.data : undefined} error={load.kind === "ok" ? undefined : LOAD_ERROR} />;
}
