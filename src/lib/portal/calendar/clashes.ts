// Booking clashes at a bookable location, across every repeat in a window.
import { expandOccurrences, overlaps } from "./occurrences";
import type { Clash, DateWindow, EventSeries } from "./types";

const DEFAULT_WINDOW_MONTHS = 12;

/**
 * `truncated` means some series had more repeats in the window than the cap,
 * so the list may be missing clashes: callers must say the check is incomplete.
 */
export type ClashCheck = { clashes: Clash[]; truncated: boolean };

/** Clashes with one event, for "Clashes with Youth Night, 12 dates". */
export type ClashGroup = { eventId: string; title: string; count: number; first: Date };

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
): ClashCheck {
  if (!holdsTheRoom(candidate)) return { clashes: [], truncated: false };
  const mine = expandOccurrences(candidate, window.from, window.to);
  const theirs = existing
    .filter((other) => other.id !== candidate.id && holdsTheRoom(other))
    .map((other) => expandOccurrences(other, window.from, window.to));
  const truncated = mine.truncated || theirs.some((t) => t.truncated);

  const clashes = theirs
    .flatMap((t) => t.occurrences)
    .filter((o) => mine.occurrences.some((m) => overlaps(m.startsAt, m.endsAt, o.startsAt, o.endsAt)))
    .map((o) => ({ eventId: o.eventId, title: o.title, startsAt: o.startsAt }))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return { clashes, truncated };
}

/** One entry per clashing event, in order of its first clash, with the number of dates. */
export function groupClashes(clashes: readonly Clash[]): ClashGroup[] {
  return clashes.reduce<ClashGroup[]>((groups, c) => {
    const found = groups.find((g) => g.eventId === c.eventId);
    if (!found) return [...groups, { eventId: c.eventId, title: c.title, count: 1, first: c.startsAt }];
    return groups.map((g) => (g === found ? { ...g, count: g.count + 1 } : g));
  }, []);
}

function holdsTheRoom(e: EventSeries): boolean {
  return e.locationBookable && e.status !== "declined";
}

function defaultWindow(candidate: EventSeries): DateWindow {
  const to = new Date(candidate.startsAt.getTime());
  to.setUTCMonth(to.getUTCMonth() + DEFAULT_WINDOW_MONTHS);
  return { from: candidate.startsAt, to };
}
