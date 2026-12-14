import Link from "next/link";
import { formatTorontoDate, formatTorontoTime } from "@/lib/portal/calendar/format";
import type { NewEvent } from "@/lib/portal/seen/sections";

const LINK =
  "inline-flex min-h-11 items-center rounded font-semibold text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

const when = (e: NewEvent) =>
  e.allDay ? formatTorontoDate(e.startsAt) : `${formatTorontoDate(e.startsAt)}, ${formatTorontoTime(e.startsAt)}`;

/**
 * Events added since the last visit, so a new event in another month is easy to find.
 * Hidden when there's nothing new.
 */
export function NewSinceVisit({ items, more }: { items: NewEvent[]; more: number }) {
  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="calendar-new-heading"
      className="mb-6 rounded-lg bg-white p-5 shadow-sm ring-1 ring-gold/60"
    >
      <h2 id="calendar-new-heading" className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">
        New since your last visit
      </h2>
      <ul className="mt-2 space-y-1">
        {items.map((e) => (
          <li key={e.id} className="flex flex-wrap items-baseline gap-x-3">
            <Link href={e.href} className={LINK}>
              {e.title}
            </Link>
            <time dateTime={e.startsAt.toISOString()} className="text-sm text-subtext">
              {when(e)}
            </time>
          </li>
        ))}
      </ul>
      {more > 0 ? <p className="mt-2 text-sm text-subtext">and {more} more</p> : null}
    </section>
  );
}
