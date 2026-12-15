// The two views of a plan for its writers, once it has been submitted: the
// draft they edit and the snapshot reviewers read.
import Link from "next/link";

const planHref = (ministryId: string) => `/portal/plans/${ministryId}`;

/** Edit draft and View submitted plan, for a writer once the plan has a snapshot. */
export function PlanViewTabs({ ministryId, current }: { ministryId: string; current: "edit" | "read" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${
        on ? "border-navy text-navy" : "border-transparent text-subtext hover:text-navy"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Plan views" className="flex gap-2 border-b border-silver/70">
      {tab(planHref(ministryId), "Edit draft", current === "edit")}
      {tab(`${planHref(ministryId)}?mode=submitted`, "View submitted plan", current === "read")}
    </nav>
  );
}
