// Fixture rows for the dev-only search preview, run through the same groupRows
// as the live loader. Every title here is invented.
import { type SearchGroups, groupRows } from "@/lib/portal/search/load";
import type { Section } from "@/lib/portal/seen/sections";

/** The query the results states show. */
export const PREVIEW_QUERY = "parking";

/** Monday, January 4, 2027, 10:00 AM in Toronto, matching the home preview. */
export const SEARCH_NOW = new Date("2027-01-04T15:00:00Z");

const row = (section: Section, id: string, title: string, at: string, rank: number) => ({ section, id, title, at, rank });

const ROWS = [
  row("updates", "u1", "Parking changes for Consecration Sunday", "2027-01-03T16:00:00Z", 0.9),
  row("updates", "u2", "Office hours and parking over the holidays", "2026-12-22T15:00:00Z", 0.6),
  row("calendar", "e1", "Parking team walkthrough", "2027-01-08T00:00:00Z", 0.8),
  // Eleven forum rows: the loader returns one past the ten it shows, so "See all forum results" appears.
  ...Array.from({ length: 11 }, (_, i) =>
    row("forum", `t${i + 1}`, i === 0 ? "Parking after service" : `Parking lot question ${i + 1}`, `2026-12-${String(30 - i).padStart(2, "0")}T15:00:00Z`, 0.7 - i * 0.01),
  ),
];

export type SearchState = "results" | "none";

/** "results" fills all three groups; "none" is a query nothing matches. */
export function previewGroups(state: SearchState): SearchGroups {
  return groupRows(state === "none" ? [] : ROWS);
}
