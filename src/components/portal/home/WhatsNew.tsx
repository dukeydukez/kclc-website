"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { markAllSeen } from "@/lib/portal/seen/actions";
import { SEEN_EVENT, type SeenDetail } from "@/lib/portal/seen/events";
import { formatWhatsNewStamp } from "@/lib/portal/seen/format";
import { SECTIONS, type Section, type WhatsNewItem } from "@/lib/portal/seen/sections";
import { SearchBox } from "../search/SearchBox";
import { Button, Card, EmptyState } from "../ui";

const LABELS: Readonly<Record<Section, string>> = { updates: "Update", calendar: "Event", forum: "Thread" };
const LINK =
  "inline-flex min-h-11 items-center rounded font-semibold text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = { items: WhatsNewItem[]; more: number; now?: Date };

/** What was added since the person last opened each section, with one button to clear it all. */
export function WhatsNew({ items, more, now }: Props) {
  const [cleared, setCleared] = useState(false);
  const [pending, startTransition] = useTransition();
  const empty = cleared || items.length === 0;

  function markAll() {
    startTransition(async () => {
      try {
        const res = await markAllSeen();
        if (!res.ok) return;
        setCleared(true);
        const detail: SeenDetail = { sections: [...SECTIONS] };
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
      action={
        empty ? null : (
          <Button variant="quiet" onClick={markAll} disabled={pending}>
            Mark all as seen
          </Button>
        )
      }
    >
      <SearchBox className="mb-4" />
      {empty ? (
        <EmptyState title="You’re all caught up." />
      ) : (
        <>
          <ul className="space-y-3">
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
          {more > 0 ? <p className="mt-3 text-sm text-subtext">and {more} more</p> : null}
        </>
      )}
    </Card>
  );
}
