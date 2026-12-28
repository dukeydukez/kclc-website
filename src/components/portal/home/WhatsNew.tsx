"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CHANGES_PATH } from "@/lib/portal/changes/path";
import { applyBadge } from "@/lib/portal/push/badge";
import { markAllSeen } from "@/lib/portal/seen/actions";
import { SEEN_EVENT, type SeenDetail } from "@/lib/portal/seen/events";
import { formatWhatsNewStamp } from "@/lib/portal/seen/format";
import { NO_MORE, SEEN_SECTIONS, SECTIONS, type MoreBySection, type Section, type WhatsNewItem } from "@/lib/portal/seen/sections";
import { SearchBox } from "../search/SearchBox";
import { Button, Card, EmptyState } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";

const LABELS: Readonly<Record<Section, string>> = { updates: "Update", calendar: "Event", forum: "Thread" };
const LINK =
  "inline-flex min-h-11 items-center rounded font-semibold text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

const SECTION_LINKS: Readonly<Record<Section, { name: string; href: string }>> = {
  updates: { name: "Updates", href: "/portal/updates" },
  calendar: { name: "Calendar", href: "/portal/calendar" },
  forum: { name: "Forum", href: "/portal/forum" },
};

type Props = { items: WhatsNewItem[]; more: number; moreBySection?: MoreBySection; latestChange?: { title: string } | null; now?: Date };

/** "4 more: 2 in Updates, 2 in Forum", each section name a link. Falls back to a plain count when the split is unknown. */
function MoreLine({ more, bySection }: { more: number; bySection: MoreBySection }) {
  const parts = SECTIONS.filter((s) => bySection[s] > 0);
  if (parts.length === 0) return <p className="mt-3 text-sm text-subtext">and {more} more</p>;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-1 text-sm text-subtext">
      <span>{more} more:</span>
      {parts.map((s, i) => (
        <span key={s} className="inline-flex items-center">
          <span className="inline-flex items-center gap-1">
            <span>{bySection[s]} in</span>
            <Link href={SECTION_LINKS[s].href} className={LINK}>
              {SECTION_LINKS[s].name}
            </Link>
          </span>
          {i < parts.length - 1 ? <span aria-hidden="true">,</span> : null}
        </span>
      ))}
    </p>
  );
}

/** What was added since the person last opened each section, with one button to clear it all. */
export function WhatsNew({ items, more, moreBySection = NO_MORE, latestChange = null, now }: Props) {
  const { readOnly } = useViewAs();
  const [cleared, setCleared] = useState(false);
  const [pending, startTransition] = useTransition();
  const empty = cleared || (items.length === 0 && !latestChange);

  function markAll() {
    startTransition(async () => {
      try {
        const res = await markAllSeen();
        if (!res.ok) return;
        setCleared(true);
        void applyBadge(res.badge ?? null);
        const detail: SeenDetail = { sections: [...SEEN_SECTIONS] };
        window.dispatchEvent(new CustomEvent(SEEN_EVENT, { detail }));
      } catch {
        // The call itself failed (network, deploy skew). Stay quiet; the items stay.
      }
    });
  }

  const clock = now ?? new Date();
  return (
    <Card
      id="whats-new-heading"
      title="New since your last visit"
    >
      {empty ? (
        <EmptyState title="You’re all caught up." />
      ) : (
        <>
          <ul className="space-y-3">
            {latestChange ? (
              <li>
                <p className="text-xs text-subtext">
                  <span className="font-semibold uppercase tracking-eyebrow text-burgundy">New in the portal</span>
                </p>
                <Link href={CHANGES_PATH} className={LINK}>
                  {latestChange.title}
                </Link>
              </li>
            ) : null}
            {items.map((item) => (
              <li key={`${item.section}-${item.id}`}>
                <p className="text-xs text-subtext">
                  <span className="font-semibold uppercase tracking-eyebrow text-burgundy">{LABELS[item.section]}</span> ·{" "}
                  <time dateTime={new Date(item.createdAt).toISOString()}>{formatWhatsNewStamp(new Date(item.createdAt), clock)}</time>
                </p>
                <Link href={item.href} className={LINK}>
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
          {more > 0 ? <MoreLine more={more} bySection={moreBySection} /> : null}
          {/* What they've seen is theirs: no clearing it while viewing as them. */}
          {readOnly ? null : (
            <div className="mt-1">
              <Button variant="quiet" onClick={markAll} disabled={pending} className="-ml-1">
                Mark all as seen
              </Button>
            </div>
          )}
        </>
      )}
      <SearchBox className="mt-4" />
    </Card>
  );
}
