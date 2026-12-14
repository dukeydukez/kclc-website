import { MANIFEST_PRIORITIES, type MonthTheme, themeFor } from "@/lib/portal/calendar/themes";
import { Badge } from "./ui";

/** "March theme: Life Management". */
export const themeLabel = (theme: MonthTheme) => `${theme.month} theme: ${theme.theme}`;

/** Outside 2027 there's no month theme, so the cue falls back to the three priorities. */
const MANIFEST_TAG = "Manifest Growth · Provision · Impact";

const TONE = {
  light: "text-burgundy",
  navy: "text-gold",
} as const;

/**
 * One quiet line that marks a screen as KCLC's: this month's 2027 theme, from
 * the same data the home page uses. `tone="navy"` is for navy bands.
 */
export function ThemeLine({ date = new Date(), tone = "light", className = "" }: { date?: Date; tone?: keyof typeof TONE; className?: string }) {
  const theme = themeFor(date);
  return (
    <p className={`text-xs font-semibold uppercase tracking-label ${TONE[tone]} ${className}`.trim()}>
      {theme ? themeLabel(theme) : MANIFEST_TAG}
    </p>
  );
}

/** The three Manifest priorities as a legend for the priority badges on events. */
export function ManifestLegend() {
  return (
    <ul aria-label="Manifest priorities" className="flex flex-wrap gap-2">
      {MANIFEST_PRIORITIES.map((p) => (
        <li key={p}>
          <Badge tone="burgundy" dot>
            {p}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
