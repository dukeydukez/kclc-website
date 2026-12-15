// A stand-in for people who can read a plan but not edit it. Task 7 replaces
// this with the full reader (sections, snapshots and comments).
import type { PlanDetail } from "@/lib/portal/plans/detail";
import { LOCKED } from "@/lib/portal/plans/errors";
import { planReviewStateLabel, planStatusLabel } from "@/lib/portal/plans/statuses";
import { Badge, pageClass } from "../ui";

export function PlanReaderPlaceholder({ plan }: { plan: PlanDetail }) {
  return (
    <div className={pageClass("3xl")}>
      <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">2027 ministry plan</p>
      <h1 className="font-[family-name:var(--font-display)] text-3xl text-balance text-navy">{plan.name}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Badge tone="neutral">{planStatusLabel(plan.round)}</Badge>
        <Badge tone="neutral">{planReviewStateLabel(plan.reviewState)}</Badge>
      </div>
      {plan.round === "final" ? <p className="mt-4 text-sm font-semibold text-navy">{LOCKED}</p> : null}
    </div>
  );
}
