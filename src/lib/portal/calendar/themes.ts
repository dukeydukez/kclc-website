// 2027 monthly themes, judged on the Toronto calendar month.
import { toLocalMs } from "./zone";

const THEME_YEAR = 2027;

const THEMES_2027 = [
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
] as const;

export type MonthTheme = { month: string; theme: string };

/** The month's theme in Toronto, or null outside 2027. */
export function themeFor(date: Date): MonthTheme | null {
  const local = new Date(toLocalMs(date));
  if (local.getUTCFullYear() !== THEME_YEAR) return null;
  const { month, theme } = THEMES_2027[local.getUTCMonth()];
  return { month, theme };
}
