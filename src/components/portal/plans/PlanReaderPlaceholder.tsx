// A stand-in for people who can read a plan but not edit it. Task 7 replaces
// this with the full reader (sections, snapshots and comments). It already
// says when an admin entered the latest round from the Word form, offers an
// admin at aal2 the Enter from Word form link, and asks an admin at aal1 to
// finish two-step sign-in before entering one.
import Link from "next/link";
import type { PlanDetail } from "@/lib/portal/plans/detail";
import { LOCKED } from "@/lib/portal/plans/errors";
import { planReviewStateLabel, planStatusLabel } from "@/lib/portal/plans/statuses";
import { Badge, pageClass } from "../ui";

export const enteredLine = (name: string) => `Entered by ${name} from the Word form`;
export const ENTER_NEEDS_AAL2 = "Finish two-step sign-in to enter this plan from its Word form.";

const LINK =
  "text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const enterHref = (ministryId: string) => `/portal/plans/${ministryId}?mode=enter`;
const verifyHref = (ministryId: string) => `/portal/security/verify?next=${encodeURIComponent(`/portal/plans/${ministryId}`)}`;

export function PlanReaderPlaceholder({ plan }: { plan: PlanDetail }) {
  return (
    <div className={pageClass("3xl")}>
      <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">2027 ministry plan</p>
      <h1 className="font-[family-name:var(--font-display)] text-3xl text-balance text-navy">{plan.name}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Badge tone="neutral">{planStatusLabel(plan.round)}</Badge>
        <Badge tone="neutral">{planReviewStateLabel(plan.reviewState)}</Badge>
      </div>
      {plan.latestSnapshot?.enteredForMinistry ? (
        <p className="mt-2 text-sm text-subtext">{enteredLine(plan.latestSnapshot.submittedByName)}</p>
      ) : null}
      {plan.round === "final" ? <p className="mt-4 text-sm font-semibold text-navy">{LOCKED}</p> : null}
      {plan.viewer.canEnter ? (
        <p className="mt-4 text-sm">
          <Link href={enterHref(plan.ministryId)} className={`inline-flex min-h-11 items-center font-semibold ${LINK}`}>
            Enter from Word form
          </Link>
        </p>
      ) : null}
      {plan.viewer.needsSecondSignIn ? (
        <p className="mt-4 max-w-[60ch] text-sm text-pretty text-darktext">
          {ENTER_NEEDS_AAL2}{" "}
          <Link href={verifyHref(plan.ministryId)} className={LINK}>
            Verify my code
          </Link>
        </p>
      ) : null}
    </div>
  );
}
