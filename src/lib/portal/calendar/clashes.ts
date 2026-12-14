// Booking clashes at a bookable location, across every repeat in a window.
import { expandOccurrences, overlaps } from "./occurrences";
import type { Clash, DateWindow, EventSeries } from "./types";

const DEFAULT_WINDOW_MONTHS = 12;

/**
 * Occurrences of `existing` series that overlap any occurrence of `candidate`
 * in the window, in time order. Only counts when both are at a bookable
 * location and neither is declined; the candidate never clashes with itself.
 * The window defaults to 12 months from the candidate's start.
 */
export function findClashes(
  candidate: EventSeries,
  existing: EventSeries[],
  window: DateWindow = defaultWindow(candidate),
): Clash[] {
  if (!holdsTheRoom(candidate)) return [];
  const mine = expandOccurrences(candidate, window.from, window.to);
  if (mine.length === 0) return [];

  return existing
    .filter((other) => other.id !== candidate.id && holdsTheRoom(other))
    .flatMap((other) => expandOccurrences(other, window.from, window.to))
    .filter((theirs) => mine.some((m) => overlaps(m.startsAt, m.endsAt, theirs.startsAt, theirs.endsAt)))
    .map((theirs) => ({ eventId: theirs.eventId, title: theirs.title, startsAt: theirs.startsAt }))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

function holdsTheRoom(e: EventSeries): boolean {
  return e.locationBookable && e.status !== "declined";
}

function defaultWindow(candidate: EventSeries): DateWindow {
  const to = new Date(candidate.startsAt.getTime());
  to.setUTCMonth(to.getUTCMonth() + DEFAULT_WINDOW_MONTHS);
  return { from: candidate.startsAt, to };
}
