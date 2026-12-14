import Link from "next/link";
import type { PortalChange } from "@/lib/portal/changes/entries";
import { groupByDay } from "@/lib/portal/changes/view";
import { ThemeLine } from "../ThemeLine";
import { ButtonLink, EmptyState, pageClass } from "../ui";

const ASK_HREF = "/portal/forum/new?category=ideas";
const ASK_LINE = "Tell us what would make the portal easier. If we build it, you’ll see it here.";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function Entry({ entry }: { entry: PortalChange }) {
  return (
    <li className="rounded-md border border-line bg-white p-4">
      <h3 className="font-semibold text-balance text-navy">{entry.title}</h3>
      <p className="mt-1 text-subtext">{entry.body}</p>
      {entry.href ? (
        <Link
          href={entry.href}
          className={`mt-1 inline-flex min-h-11 items-center rounded font-semibold text-navy underline underline-offset-4 ${FOCUS}`}
        >
          Try it<span className="sr-only"> : {entry.title}</span>
        </Link>
      ) : null}
    </li>
  );
}

export function ChangesScreen({ entries, themeDate }: { entries: readonly PortalChange[]; themeDate?: Date }) {
  const days = groupByDay(entries);
  return (
    <div className={pageClass("3xl")}>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff portal</p>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-balance text-navy sm:text-4xl">What’s new in the portal</h1>
          <ThemeLine date={themeDate} className="mt-1" />
        </div>
        <ButtonLink href={ASK_HREF} variant="primary">
          Ask for a feature
        </ButtonLink>
      </header>
      <p className="mb-8 text-sm text-subtext">{ASK_LINE}</p>
      {days.length === 0 ? (
        <EmptyState title="Nothing new yet">Changes to the portal will be listed here as they go live.</EmptyState>
      ) : (
        <div className="space-y-8">
          {days.map((group) => (
            <section key={group.day} aria-labelledby={`changes-${group.day}`}>
              <h2 id={`changes-${group.day}`} className="font-[family-name:var(--font-display)] text-xl text-balance text-navy">
                <time dateTime={group.day}>{group.label}</time>
              </h2>
              <ul className="mt-3 space-y-3">
                {group.items.map((entry) => (
                  <Entry key={`${entry.at}-${entry.title}`} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
