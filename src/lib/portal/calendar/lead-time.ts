// Lead-time flag: Media or Events support needed and the event starts soon.
import type { SupportTeam } from "./types";
import { DAY_MS } from "./zone";

export const LEAD_TIME_DAYS = 21;

const LEAD_TIME_TEAMS: readonly SupportTeam[] = ["media", "events"];

/** True when Media or Events support is needed and the start is under 21 days away. */
export function needsLeadTimeFlag(
  e: { startsAt: Date; supportTeams: SupportTeam[] },
  now: Date,
): boolean {
  const ahead = e.startsAt.getTime() - now.getTime();
  return (
    e.supportTeams.some((t) => LEAD_TIME_TEAMS.includes(t)) &&
    ahead >= 0 &&
    ahead < LEAD_TIME_DAYS * DAY_MS
  );
}
