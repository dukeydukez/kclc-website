// Blackout key dates hit by any repeat of a series. Mirrors the database's
// portal.blackout_label(): an occurrence covers every Toronto calendar day from
// its start date through its end date, except that ending exactly at Toronto
// midnight does not cover the day that midnight starts.
import { expandOccurrences } from "./occurrences";
import type { DateWindow, EventSeries, KeyDate } from "./types";
import { DAY_MS, torontoDateString, torontoMidnight } from "./zone";

export type BlackoutHit = { date: string; label: string };

/**
 * Blackout dates covered by any occurrence of `e`, sorted by date then label.
 * Without a window, checks from the series' start through the last blackout.
 */
export function findBlackoutHits(
  e: EventSeries,
  keyDates: KeyDate[],
  window?: DateWindow,
): BlackoutHit[] {
  const blackouts = keyDates.filter((k) => k.isBlackout);
  if (blackouts.length === 0) return [];

  const range = window ?? { from: e.startsAt, to: dayAfter(latest(blackouts)) };
  const hits = new Map<string, BlackoutHit>();
  for (const o of expandOccurrences(e, range.from, range.to)) {
    const first = torontoDateString(o.startsAt);
    const last = torontoDateString(new Date(o.endsAt.getTime() - 1));
    for (const k of blackouts) {
      if (k.date >= first && k.date <= last) {
        hits.set(`${k.date}|${k.label}`, { date: k.date, label: k.label });
      }
    }
  }
  return [...hits.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label),
  );
}

function latest(keyDates: KeyDate[]): string {
  return keyDates.reduce((max, k) => (k.date > max ? k.date : max), keyDates[0].date);
}

/** Toronto midnight at the end of a YYYY-MM-DD date. */
function dayAfter(date: string): Date {
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS);
  return torontoMidnight(next.toISOString().slice(0, 10));
}
