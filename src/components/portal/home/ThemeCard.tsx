import Image from "next/image";
import type { MonthTheme } from "@/lib/portal/calendar/themes";

const PRIORITIES = ["Manifest Growth", "Manifest Provision", "Manifest Impact"] as const;

/** This month's 2027 theme, framed by the three Manifest priorities. */
export function ThemeCard({ theme }: { theme: MonthTheme | null }) {
  return (
    <section aria-labelledby="theme-heading" className="relative overflow-hidden rounded-lg bg-navy px-6 py-8 text-white shadow-md sm:px-10 sm:py-10">
      <Image
        src="/logo-shield.png"
        alt=""
        width={260}
        height={260}
        className="pointer-events-none absolute -right-10 -top-6 h-56 w-56 opacity-[0.07] sm:h-72 sm:w-72"
      />
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold">
        {theme ? `${theme.month} 2027 theme` : "Monthly themes"}
      </p>
      <h2 id="theme-heading" className="mt-3 max-w-xl font-[family-name:var(--font-display)] text-4xl leading-tight sm:text-5xl">
        {theme ? theme.theme : "2027 themes begin in January"}
      </h2>
      <div className="mt-5 h-0.5 w-16 bg-gold" aria-hidden="true" />
      <p className="mt-5 max-w-xl text-sm text-white/75">
        {theme
          ? "Plan this month's ministry work with the theme in view, and tag each event with the priority it serves."
          : "January opens the year with Consecration. Each month after has its own theme for planning and events."}
      </p>
      <ul aria-label="2027 priorities" className="mt-5 flex flex-wrap gap-2">
        {PRIORITIES.map((p) => (
          <li key={p} className="rounded-full border border-gold/50 px-3 py-1 text-xs font-semibold text-gold">
            {p}
          </li>
        ))}
      </ul>
    </section>
  );
}
