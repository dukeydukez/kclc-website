import type { EventStatus } from "@/lib/portal/calendar/types";
import { Badge } from "../ui";

const STATUS: Record<EventStatus, { label: string; tone: "gold" | "navy" | "burgundy" }> = {
  proposed: { label: "Proposed", tone: "gold" },
  confirmed: { label: "Confirmed", tone: "navy" },
  declined: { label: "Declined", tone: "burgundy" },
};

export function StatusBadge({ status }: { status: EventStatus }) {
  const { label, tone } = STATUS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** Gold flag: Media or Events support is needed and the event is under 21 days away. */
export function LeadTimeFlag() {
  return (
    <Badge tone="gold" dot>
      Under 21 days
    </Badge>
  );
}

/** A confirmed public event: kclcministries.org lists it. The text carries the meaning, not the colour. */
export function OnWebsiteBadge() {
  return <Badge tone="navy">On the website</Badge>;
}

export function LeadershipOnlyBadge() {
  return <Badge tone="neutral">Leadership only</Badge>;
}

export const LEAD_TIME_NOTE = "Media or Events support is needed and the event is under 21 days away. Book support now.";
