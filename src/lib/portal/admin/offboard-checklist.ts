import { z } from "zod";
import type { MinistryRole } from "../database.aliases";

// The handover checklist for an offboarded person, read back from the
// profile.offboard audit row that portal.offboard_person writes.

export type OffboardSummary = {
  successorId: string | null;
  membershipsRemoved: { ministryId: string; role: MinistryRole }[];
  ministriesWithoutLead: string[];
  eventsReassigned: string[];
  eventsUnowned: string[];
  alreadySuspended: boolean;
};

const detailSchema = z.object({
  successor: z.uuid().nullable(),
  memberships_removed: z.array(z.object({ ministry_id: z.uuid(), role: z.enum(["lead", "team"]) })),
  ministries_without_lead: z.array(z.uuid()),
  events_reassigned: z.array(z.uuid()),
  events_unowned: z.array(z.uuid()),
  already_suspended: z.boolean(),
});

/** The audit row's detail as an OffboardSummary, or null when it isn't one. */
export function parseOffboardSummary(json: unknown): OffboardSummary | null {
  const parsed = detailSchema.safeParse(json);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    successorId: d.successor,
    membershipsRemoved: d.memberships_removed.map((m) => ({ ministryId: m.ministry_id, role: m.role })),
    ministriesWithoutLead: d.ministries_without_lead,
    eventsReassigned: d.events_reassigned,
    eventsUnowned: d.events_unowned,
    alreadySuspended: d.already_suspended,
  };
}

/** Things the portal can't do for the admin. Always on the list. */
export const BY_HAND = [
  "Collect any church keys, fobs or access cards.",
  "Change any shared passwords they knew, and remove them from shared accounts.",
  "Remove them from staff group chats and email lists.",
  "Pass on anything they were working on to their ministry’s team.",
  // offboard_person moves only events that start later; one already under way stays with them.
  "Check any event they’re running today. Events already under way stay in their name.",
] as const;

export const BAN_RETRY = "We couldn’t block their sign-in. Select Offboard again to retry.";
export const BAN_UNKNOWN = "Their sign-in may not be blocked yet. Select Offboard again to make sure.";

export type ChecklistNames = {
  ministries: Record<string, string>;
  events: Record<string, string>;
  successor?: string | null;
};
export type ChecklistItem = { text: string; href?: string };

/** "A", "A and B", "A, B and C". */
function joinNames(list: string[]): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/**
 * What offboarding already did, and what the admin still has to do. `banned`
 * is the sign-in block's outcome: true or false when known, null when no
 * outcome was recorded (treated like a failure), left out to say nothing.
 */
export function checklistItems(
  summary: OffboardSummary,
  names: ChecklistNames,
  opts: { banned?: boolean | null } = {},
): { done: string[]; toDo: ChecklistItem[] } {
  const ministry = (id: string) => names.ministries[id];
  const removed = summary.membershipsRemoved.map(
    (m) => `${ministry(m.ministryId) ?? "a ministry"}${m.role === "lead" ? " (lead)" : ""}`,
  );
  const moved = summary.eventsReassigned.length;

  const done = [
    summary.alreadySuspended ? "Their account was already suspended." : "Their account is suspended.",
    ...(removed.length ? [`Removed from ${joinNames(removed)}.`] : []),
    ...(moved && names.successor
      ? [`${moved} upcoming event${moved === 1 ? "" : "s"} moved to ${names.successor}.`]
      : []),
    ...(opts.banned === true ? ["They’re blocked from signing in."] : []),
  ];

  const toDo: ChecklistItem[] = [
    ...(opts.banned === false ? [{ text: BAN_RETRY }] : []),
    ...(opts.banned === null ? [{ text: BAN_UNKNOWN }] : []),
    ...BY_HAND.map((text) => ({ text })),
    ...summary.ministriesWithoutLead.map((id) => ({
      text: `Choose a new lead for ${ministry(id) ?? "a ministry"}`,
      href: `/portal/admin/ministries#ministry-${id}`,
    })),
    ...summary.eventsUnowned.map((id) => ({
      text: `Give an owner to ${names.events[id] ?? "an event"}`,
      href: `/portal/calendar/${id}`,
    })),
  ];

  return { done, toDo };
}
