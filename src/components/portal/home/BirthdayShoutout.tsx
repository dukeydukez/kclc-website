import type { HomeBirthday } from "@/lib/portal/home/select";
import { unbreakableName } from "@/lib/portal/names";

const OWN_DAY_LINE = "We see you, and we\u2019re glad God gave you to Kingsway.";
const RISE = "motion-safe:animate-birthday-rise";

/**
 * The Home birthday shout-out: one card per person celebrated today, by Toronto
 * date. The viewer's own card turns navy and adds a line from the church.
 * Renders nothing on a day without birthdays. Motion is opacity and transform
 * only, and holds still under prefers-reduced-motion.
 */
export function BirthdayShoutout({ people }: { people: HomeBirthday[] }) {
  if (people.length === 0) return null;
  return (
    <div role="status" className="mb-6 min-w-0">
      <h2 className="sr-only">Birthdays today</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {people.map((p) => (
          <li
            key={p.id}
            className={`relative min-w-0 overflow-hidden rounded-lg px-5 py-4 shadow-sm ring-1 sm:px-6 ${RISE} ${
              p.isViewer ? "bg-navy text-white ring-navy" : "bg-white text-navy ring-navy/5"
            }`}
          >
            <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${p.isViewer ? "bg-gold" : "bg-burgundy"}`} />
            <p className={`text-xs font-semibold uppercase tracking-eyebrow ${p.isViewer ? "text-gold" : "text-burgundy"}`}>
              {p.isViewer ? "Your birthday" : "Birthday today"}
            </p>
            <p className="mt-1 text-balance [overflow-wrap:anywhere] font-[family-name:var(--font-display)] text-2xl leading-snug">
              {p.name ? `Happy Birthday, ${unbreakableName(p.name)}!` : "Happy Birthday!"}
            </p>
            {p.isViewer ? <p className="mt-1 text-sm text-white/85">{OWN_DAY_LINE}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
