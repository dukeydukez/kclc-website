// 2027 monthly themes, judged on the Toronto calendar month.
import { toLocalMs } from "./zone";

const THEME_YEAR = 2027;

/** A theme verse. `ref` is the reference only; the view adds "(KJV)". */
export type ThemeVerse = { text: string; ref: string };

export type MonthTheme = { month: string; theme: string; verse?: ThemeVerse };

// Verses stay empty until Dwayne supplies verified KJV text for each theme.
const THEMES_2027: readonly MonthTheme[] = [
  { month: "January", theme: "Consecration" },
  { month: "February", theme: "Love & Missions" },
  { month: "March", theme: "Life Management" },
  { month: "April", theme: "Relationship" },
  { month: "May", theme: "Health" },
  { month: "June", theme: "Evangelism" },
  { month: "July", theme: "Faith" },
  { month: "August", theme: "Family" },
  { month: "September", theme: "Outreach" },
  { month: "October", theme: "Leadership" },
  { month: "November", theme: "Worship" },
  { month: "December", theme: "Prophetic" },
];

/** All twelve 2027 themes, January first. */
export function themes2027(): readonly MonthTheme[] {
  return THEMES_2027;
}

/** The three Manifest priorities every month's theme is planned against. */
export const MANIFEST_PRIORITIES = ["Manifest Growth", "Manifest Provision", "Manifest Impact"] as const;

/** The three priorities as one line, worded exactly as home prints them. */
export const MANIFEST_LINE = MANIFEST_PRIORITIES.join(" · ");

/** The theme for a "YYYY-MM" calendar month, or null outside 2027. */
export function themeForMonth(month: string): MonthTheme | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match || Number(match[1]) !== THEME_YEAR) return null;
  const theme = THEMES_2027[Number(match[2]) - 1];
  return theme ?? null;
}

/** The month's theme in Toronto, or null outside 2027. */
export function themeFor(date: Date): MonthTheme | null {
  const local = new Date(toLocalMs(date));
  if (local.getUTCFullYear() !== THEME_YEAR) return null;
  const { month, theme, verse } = THEMES_2027[local.getUTCMonth()];
  return verse ? { month, theme, verse } : { month, theme };
}
