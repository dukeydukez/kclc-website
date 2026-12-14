import Image from "next/image";
import { MANIFEST_PRIORITIES as PRIORITIES, type MonthTheme } from "@/lib/portal/calendar/themes";
import { bindScripture } from "@/lib/portal/scripture";

/** This month's 2027 theme, framed by the three Manifest priorities and an optional KJV verse. */
export function ThemeCard({ theme }: { theme: MonthTheme | null }) {
  return (
    <section aria-labelledby="theme-heading" className="relative min-w-0 overflow-hidden rounded-lg bg-navy px-6 py-6 text-white shadow-md sm:px-10 sm:py-10">
      {/* Watermark sits bottom-right and only from sm up, so it never crosses the theme word. */}
      <Image
        src="/logo-shield.png"
        alt=""
        width={260}
        height={260}
        className="pointer-events-none absolute -bottom-10 -right-8 hidden h-64 w-64 opacity-[0.07] sm:block lg:h-72 lg:w-72"
      />
      <p className="relative min-w-0 text-xs font-semibold uppercase tracking-eyebrow text-gold">
        {theme ? `${theme.month} 2027 theme` : "Monthly themes"}
      </p>
      <h2 id="theme-heading" className="relative mt-3 min-w-0 max-w-[20ch] text-balance [overflow-wrap:anywhere] font-[family-name:var(--font-display)] text-4xl leading-tight sm:text-5xl">
        {theme ? theme.theme : "2027 themes begin in January"}
      </h2>
      <div className="mt-4 h-0.5 w-16 bg-gold sm:mt-5" aria-hidden="true" />
      {/* A supplied KJV verse takes the instruction's place. */}
      {theme?.verse ? (
        <figure className="relative mt-4 min-w-0 sm:mt-5 max-w-[46ch]">
          <blockquote className="font-[family-name:var(--font-display)] text-lg italic text-offwhite/85">{theme.verse.text}</blockquote>
          <figcaption className="mt-1 text-sm text-offwhite/85">{bindScripture(`${theme.verse.ref} (KJV)`)}</figcaption>
        </figure>
      ) : (
        <p className="relative mt-4 min-w-0 max-w-[46ch] text-base text-white/80 sm:mt-5">
          {theme
            ? "Plan this month’s ministry work with the theme in view, and tag each event with the priority it serves."
            : "January opens the year with Consecration. Each month after has its own theme for planning and events."}
        </p>
      )}
      {/* Each separator leads the item after it, inside one nowrap unit. The list sits
          16px left inside a clipping box, so a separator that starts a wrapped line is
          cut off: no line ever begins or ends with one, and the row stays one line tall. */}
      <div className="relative mt-4 min-w-0 overflow-hidden sm:mt-5">
        <ul role="list" className="-ml-4 flex flex-row flex-wrap gap-y-1 text-sm font-semibold text-white/90">
          {PRIORITIES.map((p, i) => (
            <li key={p} className="relative whitespace-nowrap pl-4">
              {i > 0 ? (
                <span aria-hidden="true" data-clip-ok="" className="absolute left-[5px] text-gold">
                  ·
                </span>
              ) : null}
              {p}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
