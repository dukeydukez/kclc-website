import { TORONTO, torontoDateString } from "../calendar/zone";
import type { PortalChange } from "./entries";

export type ChangeDay = { day: string; label: string; items: PortalChange[]; askedCount: number };

const LABEL = new Intl.DateTimeFormat("en-US", {
  timeZone: TORONTO,
  year: "numeric",
  month: "long",
  day: "numeric",
});

const time = (c: PortalChange) => new Date(c.at).getTime();

/** Entries grouped by Toronto calendar day, days and items newest first. */
export function groupByDay(entries: readonly PortalChange[]): ChangeDay[] {
  const sorted = [...entries].sort((a, b) => time(b) - time(a));
  const groups: ChangeDay[] = [];
  for (const entry of sorted) {
    const at = new Date(entry.at);
    const day = torontoDateString(at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(entry);
    else groups.push({ day, label: LABEL.format(at), items: [entry], askedCount: 0 });
  }
  return groups.map((g) => ({ ...g, askedCount: g.items.filter((i) => i.asked).length }));
}

/** The newest entry added strictly after `since`, or null. */
export function latestUnseen(entries: readonly PortalChange[], since: Date): PortalChange | null {
  let best: PortalChange | null = null;
  for (const entry of entries) {
    if (time(entry) > since.getTime() && (best === null || time(entry) > time(best))) best = entry;
  }
  return best;
}
