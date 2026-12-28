"use client";

import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ROLE_LABELS, ministryList } from "@/components/portal/admin/format";
import type { ChurchRole } from "@/lib/portal/database.aliases";
import { shortName } from "@/lib/portal/names";
import type { ViewAsBanner as BannerValue } from "@/lib/portal/view-as/state";
import { rememberEndedView } from "./ended";
import { type ExitReason, postExit } from "./exit";
import { goTo, reloadPage } from "./reload";

/** The CSS variable PortalShell offsets its pinned sidebar and sticky header by. */
export const VIEW_AS_BAR_VAR = "--view-as-bar";

const MINUTE = 60_000;

/** ROLE_LABELS covers the grantable roles; a member can still be viewed. */
const roleLabel = (role: ChurchRole) => (role === "member" ? "Member" : ROLE_LABELS[role]);
const EXIT_FAILED = "We couldn’t end the view. Please try again.";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const EXIT = `inline-flex min-h-11 shrink-0 items-center rounded bg-white px-4 text-sm font-semibold text-burgundy hover:bg-offwhite disabled:opacity-70 ${FOCUS}`;
const SWITCH = `inline-flex min-h-11 items-center rounded px-2 text-sm font-semibold text-white underline underline-offset-4 hover:text-white/80 disabled:opacity-70 ${FOCUS}`;

/** Publishes the bar's height, so the shell's pinned parts sit below it and it covers nothing. */
function usePublishedHeight(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(VIEW_AS_BAR_VAR, `${el.offsetHeight}px`);
    publish();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(publish) : null;
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(VIEW_AS_BAR_VAR);
    };
  }, [ref]);
}

/**
 * Whole minutes left, updated as the clock runs, and a full reload just after
 * the view runs out so the layout shows the expiry notice and the admin's own
 * portal. A view already past its time when the page loaded doesn't reload
 * again: the server just said it's live, so the clocks disagree, and a reload
 * would only loop.
 */
function useMinutesLeft(expiresAt: string, onExpire: () => void): number {
  const end = Date.parse(expiresAt);
  const [now, setNow] = useState(() => Date.now());
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const remaining = end - Date.now();
    const expiry =
      Number.isFinite(remaining) && remaining > 0
        ? setTimeout(() => {
            expire.current();
            reloadPage();
          }, remaining + 1_000)
        : null;
    return () => {
      clearInterval(tick);
      if (expiry !== null) clearTimeout(expiry);
    };
  }, [end]);
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / MINUTE)) : 0;
}

/** The last stretch: the minutes go bold and screen readers hear it once. */
const URGENT_MINUTES = 5;

const noSubscribe = () => () => {};

/** False on the server and during hydration, true once mounted in the browser. */
const useMounted = () => useSyncExternalStore(noSubscribe, () => true, () => false);

/**
 * Fixed at the first minute count inside the last stretch, so the live region
 * speaks once. Only after mount: text already in the server HTML isn't
 * announced, and the server's clock could disagree with the browser's.
 */
function useLastStretch(minutes: number): number | null {
  const mounted = useMounted();
  const [announced, setAnnounced] = useState<number | null>(null);
  // Set while rendering, once (React's "adjust state when a value changes" pattern).
  if (mounted && minutes > 0 && minutes <= URGENT_MINUTES && announced === null) setAnnounced(minutes);
  return announced;
}

const endsIn = (name: string, minutes: number) =>
  `Viewing as ${name} ends in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;

/** More than this many ministries shorten to these plus a count on a phone. */
const PHONE_MINISTRIES = 2;

/**
 * "Celine can’t get in yet: two-step setup not done (…)" with the part before
 * the first colon in bold, so the block reads first. No colon: one plain line.
 */
function WarningText({ text }: { text: string }) {
  const cut = text.indexOf(": ");
  if (cut < 0) return <span>{text}</span>;
  return (
    <span>
      <strong className="font-semibold">{text.slice(0, cut + 1)}</strong>
      {text.slice(cut + 1)}
    </span>
  );
}

const WarningIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="mt-0.5 size-4 shrink-0">
    <path
      fillRule="evenodd"
      d="M8.48 2.88a1.75 1.75 0 0 1 3.04 0l6.25 11.1A1.75 1.75 0 0 1 16.25 16.6H3.75a1.75 1.75 0 0 1-1.52-2.62l6.25-11.1ZM10 6.5a.85.85 0 0 0-.85.85v3.6a.85.85 0 0 0 1.7 0v-3.6A.85.85 0 0 0 10 6.5Zm0 8.1a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
      clipRule="evenodd"
    />
  </svg>
);

const Sep = () => (
  <span aria-hidden="true" data-sep="" className="mx-1 text-white/60 lg:ml-0">
    ·
  </span>
);

/**
 * A detail with its separator dot in front. A no-break space glues the dot to
 * the detail's first word, so a line can break before the dot but never just
 * after it: no line ends in a stranded dot. `dotClassName` can hide the dot
 * where the detail starts a line of its own.
 */
function Detail({ children, className = "", dotClassName }: { children: ReactNode; className?: string; dotClassName?: string }) {
  return (
    <span className={className}>
      <span className={dotClassName}>
        <Sep />
        {"\u00A0"}
      </span>
      {children}
    </span>
  );
}

/**
 * The ministries. Up to two show as they are. More than two: a phone shows the
 * first two and a count, and the full list stays for screen readers and for
 * the desktop bar, which has the room.
 */
function Ministries({ names }: { names: string[] }) {
  if (names.length <= PHONE_MINISTRIES) return <span>{ministryList(names)}</span>;
  return (
    <>
      <span data-ministries-short="" aria-hidden="true" className="lg:hidden">
        {`${ministryList(names.slice(0, PHONE_MINISTRIES))} +${names.length - PHONE_MINISTRIES}`}
      </span>
      <span data-ministries-full="" className="sr-only lg:not-sr-only">
        {ministryList(names)}
      </span>
    </>
  );
}

/**
 * The bar above the portal shell while a Super Admin views as someone: who,
 * their role and ministries, that it's read-only and how long is left, and the
 * way out. Its own colour (burgundy, white text) so it never reads as normal UI.
 * It sits in the page flow above the shell and stays pinned to the top, so it
 * reserves its own height; on a narrow screen the details wrap and Exit stays
 * at the right.
 */
export function ViewAsBanner({ value }: { value: BannerValue }) {
  const ref = useRef<HTMLDivElement>(null);
  usePublishedHeight(ref);
  const name = shortName(value.name);
  const minutes = useMinutesLeft(value.expiresAt, () => rememberEndedView(name));
  const announced = useLastStretch(minutes);
  // "Ending now" (0) is the most urgent moment, so it is bold too.
  const urgent = minutes <= URGENT_MINUTES;
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const leave = async (reason: ExitReason) => {
    setPending(true);
    setFailed(false);
    try {
      goTo(await postExit(reason));
    } catch {
      setFailed(true);
      setPending(false);
    }
  };

  return (
    <div
      ref={ref}
      role="region"
      aria-label="Viewing as someone else"
      data-view-as-banner=""
      className="sticky top-0 z-40 bg-burgundy pt-[env(safe-area-inset-top)] text-white shadow-sm"
    >
      <div className="flex items-center gap-3 px-4 py-1 lg:px-6">
        <div className="min-w-0 flex-1 lg:flex lg:items-center lg:gap-6">
          {/*
            Phone: who and their role on one line, the ministries on a second line of
            their own (no dot to strand), each cut short with an ellipsis if need be,
            so the bar keeps one height. Desktop: all one line with dots between.
          */}
          <div className="flex min-h-10 items-center lg:min-h-11">
            <div data-view-as-who="" className="min-w-0 text-sm lg:flex lg:flex-wrap lg:items-center lg:gap-x-2">
              <p className="truncate lg:contents">
                <span className="font-semibold lg:whitespace-nowrap">{`Viewing as ${name}`}</span>{" "}
                <Detail className="lg:whitespace-nowrap">{roleLabel(value.role)}</Detail>
              </p>
              {value.ministries.length > 0 ? (
                <p className="truncate lg:contents">
                  <Detail dotClassName="hidden lg:inline">
                    <Ministries names={value.ministries} />
                  </Detail>
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3">
            <p className="flex items-center gap-x-2 whitespace-nowrap text-sm">
              <span className="font-semibold">Read-only</span>
              <Detail className="whitespace-nowrap">
                <span className={urgent ? "font-semibold" : undefined}>{minutes > 0 ? `${minutes} min left` : "Ending now"}</span>
              </Detail>
            </p>
            <button type="button" className={SWITCH} disabled={pending} onClick={() => void leave("switch")}>
              Switch person
            </button>
          </div>
        </div>
        <button type="button" className={EXIT} disabled={pending} onClick={() => void leave("exit")}>
          Exit
        </button>
      </div>
      <p data-view-as-live="" role="status" aria-live="polite" className="sr-only">
        {announced === null ? "" : endsIn(name, announced)}
      </p>
      {value.warning ? (
        <p data-view-as-warning="" className="flex gap-2 border-t border-white/40 px-4 py-2 text-sm lg:px-6">
          <WarningIcon />
          <WarningText text={value.warning} />
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="border-t border-white/40 px-4 py-2 text-sm font-semibold lg:px-6">
          {EXIT_FAILED}
        </p>
      ) : null}
    </div>
  );
}
