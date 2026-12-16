"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import type { DirectoryData } from "@/lib/portal/directory/load";
import { type DirectoryCard, ROLE_LABEL, filterCards } from "@/lib/portal/directory/view";
import { Avatar } from "../Avatar";
import { useOnline } from "../online/OnlineContext";
import { INPUT } from "../calendar/FormControls";
import { ThemeLine } from "../ThemeLine";
import { Badge, Button, EmptyState, pageClass } from "../ui";
import { ContactDialog, type ContactPreview, type ContactTarget } from "./ContactDialog";
import { unbreakableName } from "@/lib/portal/names";

type Props = {
  data: DirectoryData;
  /** From ?online=1. Only honoured for viewers who can see who is online. */
  initialOnlineOnly?: boolean;
  /** The address-bar param the filter writes. The dev preview uses its own because ?online= fakes who is online there. */
  onlineParam?: string;
  /** Dev preview only: open the form for this person on load, in this state, and the day the theme line reads as. */
  preview?: { openFor?: string; contact?: ContactPreview; themeDate?: Date };
};

/** Lets a long address wrap after the @ before it breaks mid-word. */
function EmailText({ email }: { email: string }) {
  const at = email.lastIndexOf("@");
  if (at < 1) return <>{email}</>;
  return (
    <>
      {email.slice(0, at + 1)}
      <wbr />
      {email.slice(at + 1)}
    </>
  );
}

/** A 44px-tall hit area for each contact link (WCAG 2.5.8 asks for 24). */
const CONTACT_LINK =
  "inline-flex min-h-11 items-center rounded text-navy underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function PersonCard({ card, self, onContact }: { card: DirectoryCard; self: boolean; onContact: (el: HTMLButtonElement) => void }) {
  const online = useOnline()?.has(card.id) ?? false;
  const shownName = card.preferredName ?? card.name;
  return (
    <li id={`person-${card.id}`} className="flex min-w-0 scroll-mt-24 flex-col rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5">
      <div className="flex items-center gap-4">
        <Avatar name={card.name} src={card.avatarUrl} size="lg" online={online} />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-navy [overflow-wrap:anywhere]">{unbreakableName(shownName)}</h2>
          {card.preferredName ? <p className="text-sm text-subtext [overflow-wrap:anywhere]">{unbreakableName(card.name)}</p> : null}
          {card.roleTitle ? <p className="text-sm text-subtext">{card.roleTitle}</p> : null}
        </div>
      </div>
      {card.birthday ? (
        <p className="mt-3 text-sm text-navy">
          <span className="font-semibold text-burgundy">Birthday:</span> {card.birthday}
          {card.birthYear ? `, ${card.birthYear}` : null}
        </p>
      ) : null}
      {card.ministries.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={`${shownName}’s ministries`}>
          {card.ministries.map((m) => (
            <li key={m.id}>
              <Badge tone={m.role === "lead" ? "gold" : "neutral"} dot={m.role === "lead"}>
                {m.name} · {ROLE_LABEL[m.role]}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {card.email || card.phone ? (
        <dl className="mt-3 text-sm">
          {card.email ? (
            <div className="flex min-w-0 items-center gap-2">
              <dt className="font-semibold text-burgundy">Email</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">
                <a href={`mailto:${card.email}`} className={CONTACT_LINK}>
                  <EmailText email={card.email} />
                </a>
              </dd>
            </div>
          ) : null}
          {card.phone ? (
            <div className="flex items-center gap-2">
              <dt className="font-semibold text-burgundy">Phone</dt>
              <dd>
                <a href={`tel:${card.phone.replace(/[^\d+]/g, "")}`} className={CONTACT_LINK}>
                  {card.phone}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <div className="mt-auto pt-4">
        {self ? (
          <p className="text-sm text-subtext">
            This is you. Change what others see in{" "}
            <Link href="/portal/account" className="text-navy underline underline-offset-2">
              My account
            </Link>
            .
          </p>
        ) : (
          <Button variant="secondary" onClick={(e) => onContact(e.currentTarget)}>
            {/* The accessible name starts with the visible label (WCAG 2.5.3): "Contact me: Name". */}
            Contact me<span className="sr-only">: {shownName}</span>
          </Button>
        )}
      </div>
    </li>
  );
}

export function DirectoryScreen({ data, preview, initialOnlineOnly = false, onlineParam = "online" }: Props) {
  const online = useOnline();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [ministryId, setMinistryId] = useState("");
  const initial = preview?.openFor ? data.cards.find((c) => c.id === preview.openFor) : undefined;
  const [target, setTarget] = useState<ContactTarget | null>(initial ? { id: initial.id, name: initial.preferredName ?? initial.name } : null);
  const opener = useRef<HTMLElement | null>(null);
  // The filter exists only for viewers who can see who is online (admins); for everyone else the param is ignored.
  const [onlineOnly, setOnlineOnly] = useState(initialOnlineOnly);
  const filterOnline = online !== null && onlineOnly;
  const { matched, cards } = useMemo(() => {
    const found = filterCards(data.cards, { ministryId, query });
    return { matched: found, cards: filterOnline ? found.filter((c) => online?.has(c.id)) : found };
  }, [data.cards, ministryId, query, filterOnline, online]);
  // With the filter on and nobody online, the page says so once; the count line would repeat it.
  const nobodyOnline = filterOnline && cards.length === 0 && matched.length > 0 && !query.trim() && !ministryId;
  const people = cards.length === 1 ? "1 person" : `${cards.length} people`;

  // Keeps the filter in the address bar (refresh and shared links), leaves every other param alone, and doesn't scroll.
  function changeOnlineOnly(next: boolean) {
    setOnlineOnly(next);
    const params = new URLSearchParams(window.location.search);
    if (next) params.set(onlineParam, "1");
    else params.delete(onlineParam);
    const qs = params.toString();
    router.replace(qs ? `${window.location.pathname}?${qs}` : window.location.pathname, { scroll: false });
  }

  return (
    <div className={pageClass()}>
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Who leads what</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Directory</h1>
        <ThemeLine date={preview?.themeDate} className="mt-1" />
        <p className="mt-2 max-w-[56ch] text-subtext">
          Contact details show only when someone chooses to share them. Contact me sends your message by email without
          showing you their address.
        </p>
      </header>

      <div role="search" aria-label="Filter the directory" className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-56 sm:max-w-xs">
          <label htmlFor="directory-name" className="mb-1 block text-sm font-semibold text-navy">
            Name
          </label>
          <input
            id="directory-name"
            type="text"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            className={`${INPUT} border-line`}
            autoComplete="off"
          />
        </div>
        <div className="min-w-0 flex-1 basis-56 sm:max-w-xs">
          <label htmlFor="directory-ministry" className="mb-1 block text-sm font-semibold text-navy">
            Ministry
          </label>
          <select
            id="directory-ministry"
            value={ministryId}
            onChange={(e) => setMinistryId(e.currentTarget.value)}
            className={`${INPUT} border-line`}
          >
            <option value="">All ministries</option>
            {data.ministries.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        {online ? (
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-navy">
            <input
              type="checkbox"
              checked={onlineOnly}
              onChange={(e) => changeOnlineOnly(e.currentTarget.checked)}
              className="h-5 w-5 accent-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
            />
            Online now
          </label>
        ) : null}
      </div>
      <p className="mt-4 text-sm text-subtext empty:hidden" aria-live="polite">
        {nobodyOnline ? null : `Showing ${people}.`}
      </p>

      {cards.length > 0 ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => (
            <PersonCard
              key={card.id}
              card={card}
              self={card.id === data.viewerId}
              onContact={(el) => {
                opener.current = el;
                setTarget({ id: card.id, name: card.preferredName ?? card.name });
              }}
            />
          ))}
        </ul>
      ) : (
        <div className="mt-4">
          {nobodyOnline ? (
            <EmptyState title="Nobody else is online right now." />
          ) : (
            <EmptyState title={data.cards.length === 0 ? "Nobody is in the directory yet." : "Nobody matches that search."}>
              {data.cards.length === 0 ? "Approved people appear here." : "Try another name or ministry."}
            </EmptyState>
          )}
        </div>
      )}

      <ContactDialog target={target} returnFocus={opener} onClose={() => setTarget(null)} preview={preview?.contact} />
    </div>
  );
}
