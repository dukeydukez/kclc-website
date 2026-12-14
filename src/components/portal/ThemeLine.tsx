import { MANIFEST_LINE, MANIFEST_PRIORITIES, type MonthTheme, themeFor } from "@/lib/portal/calendar/themes";
import { Badge } from "./ui";

/** "March theme: Life Management". */
/**
 * MANIFEST_LINE with non-breaking spaces inside each priority and after each
 * separator, so a "·" always travels with the priority after it and never
 * ends a line. The text reads exactly as MANIFEST_LINE.
 */
const MANIFEST_UNBROKEN = MANIFEST_LINE.split(" · ")
  .map((p) => p.replace(/ /g, "\u00a0"))
  .join(" ·\u00a0");

export const themeLabel = (theme: MonthTheme) => `${theme.month} theme: ${theme.theme}`;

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
    <p className={`text-sm font-semibold ${TONE[tone]} ${className}`.trim()}>
      {/* Outside 2027 there's no month theme, so the cue falls back to the three priorities. */}
      {theme ? themeLabel(theme) : MANIFEST_UNBROKEN}
    </p>
  );
}

/**
 * The year's three Manifest priorities, labelled as such. Events don't carry a
 * priority tag yet, so this keys nothing and makes no legend claim.
 */
export function YearPriorities() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p id="year-priorities" className="text-xs font-semibold uppercase tracking-eyebrow text-subtext">
        2027 priorities
      </p>
      <ul aria-labelledby="year-priorities" className="flex flex-wrap gap-2">
        {MANIFEST_PRIORITIES.map((p) => (
          <li key={p}>
            <Badge tone="burgundy">{p}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}
