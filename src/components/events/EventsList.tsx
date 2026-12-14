import Link from "next/link";
import { type PublicOccurrence, groupByMonth } from "@/lib/events/view";
import { formatTorontoRange } from "@/lib/portal/calendar/format";

/** The public calendar by Toronto month, or a short empty state pointing to Sunday. */
export default function EventsList({ items }: { items: PublicOccurrence[] }) {
  if (items.length === 0) {
    return (
      <p className="text-pretty text-lg leading-relaxed text-subtext">
        No public events are on the calendar right now.{" "}
        <Link href="/visit" className="font-semibold text-burgundy underline underline-offset-4 hover:text-navy">
          Join us on Sunday.
        </Link>
      </p>
    );
  }

  return (
    <div className="space-y-16">
      {groupByMonth(items).map((group) => {
        const headingId = `month-${group.month.replace(/\s+/g, "-").toLowerCase()}`;
        return (
          <section key={group.month} aria-labelledby={headingId}>
            <h2 id={headingId} className="font-display text-3xl font-bold text-navy md:text-4xl">
              {group.month}
            </h2>
            <div className="mt-2 h-1 w-16 bg-gold" />
            <ul className="mt-8 divide-y divide-navy/10 border-y border-navy/10">
              {group.items.map((item) => (
                <li key={`${item.id}-${item.startsAt.toISOString()}`} className="py-6">
                  <p className="text-sm font-semibold text-burgundy">
                    <time dateTime={item.startsAt.toISOString()}>
                      {formatTorontoRange(item.startsAt, item.endsAt, item.allDay)}
                    </time>
                  </p>
                  <h3 className="mt-2 break-words font-display text-2xl font-bold text-navy">{item.title}</h3>
                  {(item.location || item.ministry) && (
                    <p className="mt-1 break-words text-sm text-subtext">
                      {[item.location, item.ministry].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {item.summary && (
                    <p className="mt-3 max-w-2xl text-pretty break-words leading-relaxed text-darktext">{item.summary}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
