import Link from "next/link";
import type { CalendarItem } from "@/lib/portal/calendar/view";
import { Badge } from "../ui";
import { LeadTimeFlag, LeadershipOnlyBadge, StatusBadge } from "./EventBadges";

/** Keeps "9:30 PM" together so a narrow screen never strands "PM". */
export const keepTimes = (text: string) => text.replace(/ (AM|PM)\b/g, "\u00a0$1");

export const EVENT_LINK =
  "rounded font-semibold text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** One occurrence: time, linked title, where and who, and its flags. */
export function EventRow({ item }: { item: CalendarItem }) {
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-5">
      <p className="w-20 shrink-0 text-sm font-semibold text-burgundy sm:pt-0.5">{item.time}</p>
      <div className="min-w-0 flex-1">
        <Link href={`/portal/calendar/${item.eventId}`} className={`inline-flex min-h-11 items-center [overflow-wrap:anywhere] sm:min-h-0 ${EVENT_LINK}`}>
          {item.title}
        </Link>
        <p className="text-sm text-subtext">
          {item.ministryName}
          {item.locationName ? ` · ${item.locationName}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {item.priority ? (
          <Badge tone="burgundy" dot>
            {item.priority}
          </Badge>
        ) : null}
        {item.leadershipOnly ? <LeadershipOnlyBadge /> : null}
        {item.leadTime ? <LeadTimeFlag /> : null}
        <StatusBadge status={item.status} />
      </div>
    </li>
  );
}

export function EventRows({ items }: { items: CalendarItem[] }) {
  return (
    <ul className="divide-y divide-silver/60">
      {items.map((item) => (
        <EventRow key={item.key} item={item} />
      ))}
    </ul>
  );
}
