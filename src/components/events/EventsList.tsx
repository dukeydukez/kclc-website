import Link from "next/link";
import { type PublicOccurrence, type WeeklySeries, dateLine, groupByMonth, splitWeekly } from "@/lib/events/view";

const KICKER = "text-sm font-semibold text-burgundy";
const TITLE = "mt-2 break-words font-display text-2xl font-bold text-navy";
const PLACE = "mt-1 break-words text-sm text-subtext";
const SUMMARY = "mt-3 max-w-2xl text-pretty break-words leading-relaxed text-darktext";
const LIST = "mt-8 divide-y divide-navy/10 border-y border-navy/10";

function SectionHeading({ id, children }: { id: string; children: string }) {
  return (
    <>
      <h2 id={id} className="font-display text-3xl font-bold text-navy md:text-4xl">
        {children}
      </h2>
      <div className="mt-2 h-1 w-16 bg-gold" />
    </>
  );
}

function place(item: { location: string | null; ministry: string | null }) {
  return item.location || item.ministry ? <p className={PLACE}>{[item.location, item.ministry].filter(Boolean).join(" · ")}</p> : null;
}

/** Each weekly event once ("Sundays, 10:00 AM"), so the one-off events below aren't buried. */
function EveryWeek({ series }: { series: WeeklySeries[] }) {
  return (
    <section aria-labelledby="every-week">
      <SectionHeading id="every-week">Every week</SectionHeading>
      <ul className={LIST}>
        {series.map((s) => (
          <li key={`${s.when}-${s.title}`} className="py-6">
            <p className={KICKER}>{s.when}</p>
            <h3 className={TITLE}>{s.title}</h3>
            {place(s)}
            {s.summary && <p className={SUMMARY}>{s.summary}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The public calendar: weekly events once at the top, then the dated one-off
 * events by Toronto month. With no events at all, one plain line and a link to
 * plan a visit.
 */
export default function EventsList({ items }: { items: PublicOccurrence[] }) {
  if (items.length === 0) {
    return (
      <p className="text-pretty text-lg leading-relaxed text-subtext">
        <span className="block">No public events are on the calendar right now.</span>
        <Link href="/visit" className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy mt-2 inline-block font-semibold text-burgundy underline underline-offset-4 hover:text-navy">
          Plan your visit
        </Link>
      </p>
    );
  }

  const { weekly, dated } = splitWeekly(items);
  return (
    <div className="space-y-16">
      {weekly.length > 0 ? <EveryWeek series={weekly} /> : null}
      {dated.length === 0 ? <p className="text-pretty text-lg leading-relaxed text-subtext">Nothing special on the calendar right now.</p> : null}
      {groupByMonth(dated).map((group) => {
        const headingId = `month-${group.month.replace(/\s+/g, "-").toLowerCase()}`;
        return (
          <section key={group.month} aria-labelledby={headingId}>
            <SectionHeading id={headingId}>{group.month}</SectionHeading>
            <ul className={LIST}>
              {group.items.map((item) => (
                <li key={`${item.id}-${item.startsAt.toISOString()}`} className="py-6">
                  <p className={KICKER}>
                    <time dateTime={item.startsAt.toISOString()}>{dateLine(item)}</time>
                  </p>
                  <h3 className={TITLE}>{item.title}</h3>
                  {place(item)}
                  {item.summary && <p className={SUMMARY}>{item.summary}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
