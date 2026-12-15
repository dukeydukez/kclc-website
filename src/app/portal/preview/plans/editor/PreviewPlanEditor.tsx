"use client";

// The real editor with its two server calls stubbed, so the dev preview never
// reaches the server. A save succeeds, or answers the conflict when `conflict` is set.
import { PlanEditor } from "@/components/portal/plans/PlanEditor";
import type { PlanDetail } from "@/lib/portal/plans/detail";
import { CONFLICT } from "@/lib/portal/plans/errors";
import type { SaveDraft } from "@/components/portal/plans/useAutosave";

export function PreviewPlanEditor({ plan, entering, conflict }: { plan: PlanDetail; entering: boolean; conflict: boolean }) {
  const save: SaveDraft = async ({ revision }) =>
    conflict ? { ok: false, error: CONFLICT, conflict: true } : { ok: true, revision: revision + 1, savedAt: new Date().toISOString() };
  return <PlanEditor plan={plan} entering={entering} save={save} submit={async () => ({ ok: true, message: "Preview only. Nothing was submitted." })} />;
}
