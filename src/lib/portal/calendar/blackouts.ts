// Blackout key dates hit by any repeat of a series. Mirrors the database's
// portal.blackout_label(): an occurrence covers every Toronto calendar day from
// its start date through its end date, except that ending exactly at Toronto
// midnight does not cover the day that midnight starts.
import { expandOccurrences } from "./occurrences";
import type { DateWindow, EventSeries, KeyDate } from "./types";
import { DAY_MS, torontoDateString, torontoMidnight } from "./zone";

export type BlackoutHit = { date: string; label: string };

/**
 * `truncated` means the window held more repeats than the cap, so some were
 * never checked: callers must refuse rather than treat the list as complete.
 */
export type BlackoutCheck = { hits: BlackoutHit[]; truncated: boolean };

/**
 * Blackout dates covered by any occurrence of `e`, sorted by date then label.
 * Without a window, checks from Toronto midnight on the earliest blackout date
 * through the end of the latest, so a long-running series is only expanded
 * where blackouts can be.
 */
export function findBlackoutHits(e: EventSeries, keyDates: KeyDate[], window?: DateWindow): BlackoutCheck {
  const blackouts = keyDates.filter((k) => k.isBlackout);
  if (blackouts.length === 0) return { hits: [], truncated: false };

  const dates = blackouts.map((k) => k.date).sort();
  const range = window ?? { from: torontoMidnight(dates[0]), to: dayAfter(dates[dates.length - 1]) };
  const { occurrences, truncated } = expandOccurrences(e, range.from, range.to);
  const hits = new Map<string, BlackoutHit>();
  for (const o of occurrences) {
    const first = torontoDateString(o.startsAt);
    const last = torontoDateString(new Date(o.endsAt.getTime() - 1));
    for (const k of blackouts) {
      if (k.date >= first && k.date <= last) {
        hits.set(`${k.date}|${k.label}`, { date: k.date, label: k.label });
      }
    }
  }
  const sorted = [...hits.values()].sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  return { hits: sorted, truncated };
}

/** Toronto midnight at the end of a YYYY-MM-DD date. */
function dayAfter(date: string): Date {
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS);
  return torontoMidnight(next.toISOString().slice(0, 10));
}
