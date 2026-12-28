"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ROLE_LABELS, ministryList } from "@/components/portal/admin/format";
import type { ChurchRole } from "@/lib/portal/database.aliases";
import { shortName } from "@/lib/portal/names";
import type { ViewAsBanner as BannerValue } from "@/lib/portal/view-as/state";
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
function useMinutesLeft(expiresAt: string): number {
  const end = Date.parse(expiresAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const remaining = end - Date.now();
    const expiry = Number.isFinite(remaining) && remaining > 0 ? setTimeout(reloadPage, remaining + 1_000) : null;
    return () => {
      clearInterval(tick);
      if (expiry !== null) clearTimeout(expiry);
    };
  }, [end]);
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / MINUTE)) : 0;
}

const Sep = () => (
  <span aria-hidden="true" className="text-white/60">
    ·
  </span>
);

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
  const minutes = useMinutesLeft(value.expiresAt);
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
      <div className="flex items-start gap-3 px-4 py-1 lg:items-center lg:px-6">
        <div className="min-w-0 flex-1 lg:flex lg:items-center lg:gap-6">
          <p className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm">
            <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full bg-white" />
            <span className="font-semibold">{`Viewing as ${shortName(value.name)}`}</span>
            <Sep />
            <span>{roleLabel(value.role)}</span>
            {value.ministries.length > 0 ? (
              <>
                <Sep />
                <span className="text-balance">{ministryList(value.ministries)}</span>
              </>
            ) : null}
          </p>
          <div className="flex flex-wrap items-center gap-x-3">
            <p className="flex items-center gap-x-2 text-sm">
              <span className="font-semibold">Read-only</span>
              <Sep />
              <span>{minutes > 0 ? `${minutes} min left` : "Ending now"}</span>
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
      {value.warning ? (
        <p data-view-as-warning="" className="flex gap-2 border-t border-white/25 px-4 py-2 text-sm lg:px-6">
          <span aria-hidden="true">⚠</span>
          <span>{value.warning}</span>
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="border-t border-white/25 px-4 py-2 text-sm font-semibold lg:px-6">
          {EXIT_FAILED}
        </p>
      ) : null}
    </div>
  );
}
