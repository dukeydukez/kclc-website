import Link from "next/link";
import type { QueueEntry } from "@/lib/portal/calendar/screen";
import { Badge, EmptyState } from "../ui";
import { ApprovalActions } from "./ApprovalActions";
import { ClashWarning } from "./ClashWarning";
import { LeadTimeFlag } from "./EventBadges";
import { EVENT_LINK, keepTimes } from "./EventList";

/** Proposed events for leadership, soonest first, with clashes named. */
export function QueueList({ entries }: { entries: QueueEntry[] }) {
  if (entries.length === 0) {
    return <EmptyState title="Nothing waiting for approval">New proposals show up here as soon as they’re sent.</EmptyState>;
  }
  return (
    <ul className="space-y-4">
      {entries.map((e) => (
        <li key={e.eventId} className="min-w-0 rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 sm:p-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
            <div className="min-w-0 space-y-1">
              <Link href={`/portal/calendar/${e.eventId}`} className={`text-lg [overflow-wrap:anywhere] ${EVENT_LINK}`}>
                {e.title}
              </Link>
              <p className="text-sm text-darktext">{keepTimes(e.when)}</p>
              {e.repeat ? <p className="text-sm text-subtext">{e.repeat}</p> : null}
              <p className="text-sm text-subtext">
                {e.ministryName}
                {e.locationName ? ` · ${e.locationName}` : ""}
                {e.supportTeams.length > 0 ? ` · Support: ${e.supportTeams.join(", ")}` : ""}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Badge tone="gold">Proposed</Badge>
                {e.priority ? (
                  <Badge tone="burgundy" dot>
                    {e.priority}
                  </Badge>
                ) : null}
                {e.leadTime ? <LeadTimeFlag /> : null}
              </div>
            </div>
            <div className="shrink-0">
              <ApprovalActions eventId={e.eventId} title={e.title} canApprove canDecline />
            </div>
          </div>
          {e.clashes.length > 0 || e.incomplete ? (
            <div className="mt-4">
              <ClashWarning groups={e.clashes} incomplete={e.incomplete} audience="approver" />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
