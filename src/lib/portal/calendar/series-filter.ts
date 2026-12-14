// PostgREST `or` filter for event reads that must catch every series able to
// reach a window starting at `from`: one-offs that end after it, and repeats
// whose recurrence_until (a Toronto date) hasn't passed. Without the until
// check every repeat ever made matches, oldest first, and the newest are the
// ones a capped read drops. A month of slack keeps a long occurrence that
// started before its series ended; expandOccurrences() decides the exact overlap.
import { DAY_MS, localDateString, toLocalMs } from "./zone";

const SLACK_DAYS = 31;

export function seriesReachingFilter(from: Date): string {
  const untilFloor = localDateString(toLocalMs(from) - SLACK_DAYS * DAY_MS);
  return `and(recurrence.neq.none,or(recurrence_until.is.null,recurrence_until.gte.${untilFloor})),ends_at.gt.${from.toISOString()}`;
}
