import Link from "next/link";
import { forumListHref } from "../forum/CategoryTabs";
import { EmptyState } from "../ui";
import type { SearchGroup, SearchGroups } from "@/lib/portal/search/load";
import { formatWhatsNewStamp } from "@/lib/portal/seen/format";
import type { Section } from "@/lib/portal/seen/sections";

const ORDER: { section: Section; heading: string; label: string }[] = [
  { section: "updates", heading: "Updates", label: "Update" },
  { section: "calendar", heading: "Events", label: "Event" },
  { section: "forum", heading: "Forum", label: "Thread" },
];
const LINK =
  "inline-flex min-h-11 items-center rounded font-semibold text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy [overflow-wrap:anywhere]";
const YEAR = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", year: "numeric" });
const FULL = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", month: "long", day: "numeric", year: "numeric" });

/** The What's New stamp for this year, and "December 12, 2025" for any other, so old hits aren't ambiguous. */
function stamp(at: Date, now: Date): string {
  return YEAR.format(at) === YEAR.format(now) ? formatWhatsNewStamp(at, now) : FULL.format(at);
}

function Group({ section, heading, label, group, q, now }: {
  section: Section; heading: string; label: string; group: SearchGroup; q: string; now: Date;
}) {
  return (
    <section aria-labelledby={`search-${section}`}>
      <h2 id={`search-${section}`} className="mb-2 font-[family-name:var(--font-display)] text-xl text-navy">
        {heading}
      </h2>
      <ul className="divide-y divide-silver/70 overflow-hidden rounded-lg bg-white px-4 shadow-sm ring-1 ring-navy/5">
        {group.hits.map((hit) => (
          <li key={hit.id} className="py-2">
            <p className="text-xs text-subtext">
              <span className="font-semibold uppercase tracking-eyebrow text-burgundy">{label}</span> ·{" "}
              <time dateTime={hit.at.toISOString()}>{stamp(hit.at, now)}</time>
            </p>
            <Link href={hit.href} className={LINK}>
              {hit.title}
            </Link>
          </li>
        ))}
      </ul>
      {section === "forum" && group.more ? (
        <p className="mt-2">
          <Link href={forumListHref("/portal/forum", null, 1, q)} className={LINK}>
            See all forum results
          </Link>
        </p>
      ) : null}
    </section>
  );
}

/** Updates, Events, then Forum; a group with no hits is left out. */
export function SearchResults({ q, groups, now }: { q: string; groups: SearchGroups; now?: Date }) {
  const clock = now ?? new Date();
  const shown = ORDER.filter((g) => groups[g.section].hits.length > 0);
  return (
    <div className="space-y-6">
      <h1 className="font-[family-name:var(--font-display)] text-3xl text-balance [overflow-wrap:anywhere] text-navy sm:text-4xl">
        Results for “{q}”
      </h1>
      {shown.length === 0 ? (
        <EmptyState title={`Nothing matches “${q}”.`} />
      ) : (
        shown.map((g) => <Group key={g.section} {...g} group={groups[g.section]} q={q} now={clock} />)
      )}
    </div>
  );
}
