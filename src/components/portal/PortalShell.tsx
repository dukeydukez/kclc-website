"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, type RefObject, useCallback, useEffect, useId, useRef, useState } from "react";
import { NO_UNREAD, type UnreadFlags } from "@/lib/portal/seen/sections";
import { type NavItem, hasUnread, isNavActive, mobileTabs, navItems } from "@/lib/portal/shell/nav";
import { hasMoreBelow } from "@/lib/portal/shell/scroll";
import { BetaBadge } from "./BetaBadge";
import { FollowKingsway } from "./FollowKingsway";
import { NavIcon } from "./NavIcon";
import { PortalClock } from "./PortalClock";
import { SignOutButton } from "./SignOutButton";

const FOCUS_ON_NAVY = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-navy";

type Props = {
  isAdmin: boolean;
  /** Shows the Plans tab: leadership-or-above, or a ministry lead. */
  plans?: boolean;
  /** Which sections have something new; each gets a gold dot on its icon. */
  unread?: UnreadFlags;
  children: ReactNode;
  /** Overrides the router path for aria-current (the fixture preview uses it). */
  currentPath?: string;
};

// The surface behind a dot sets its ring and fill. The active sidebar row is navy with a white/10 wash,
// so its ring is that same mix. Gold is 9.5:1 on navy but 1.86:1 on white, so white surfaces use gold-deep (4.07:1).
const RING_NAVY = "ring-navy";
const RING_NAVY_ACTIVE = "ring-[color-mix(in_srgb,var(--color-navy)_90%,white)]";
const RING_WHITE = "ring-white";
type DotRing = typeof RING_NAVY | typeof RING_NAVY_ACTIVE | typeof RING_WHITE;

/**
 * A dot on the corner of an icon: gold on navy, gold-deep on white. The ring matches the surface behind it.
 * Static, and decorative: the link's hidden text speaks.
 */
function UnreadDot({ ring }: { ring: DotRing }) {
  const fill = ring === RING_WHITE ? "bg-gold-deep" : "bg-gold";
  return <span aria-hidden="true" data-unread-dot="" className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ${fill} ring-2 ${ring}`} />;
}

/** An icon with its unread dot; the hidden text adds ", new items" to the accessible name. */
function NavGlyph({ item, unread, className, ring }: { item: NavItem; unread: boolean; className: string; ring: DotRing }) {
  return (
    <span className="relative inline-flex shrink-0">
      <NavIcon name={item.key} className={className} />
      {unread ? <UnreadDot ring={ring} /> : null}
    </span>
  );
}

const NEW_ITEMS = <span className="sr-only">, new items</span>;

function Wordmark() {
  return (
    <Link href="/portal" className={`flex items-center gap-3 rounded ${FOCUS_ON_NAVY}`}>
      <Image src="/logo-shield.png" alt="" width={40} height={40} className="h-10 w-10" />
      <span className="leading-tight">
        <span className="block font-[family-name:var(--font-display)] text-lg text-white">Kingsway</span>
        <span className="block whitespace-nowrap text-tab font-semibold uppercase tracking-eyebrow text-gold">
          Staff Portal
          <BetaBadge tone="navy" />
        </span>
      </span>
    </Link>
  );
}

/**
 * How far a focused control stays above the tab bar (WCAG 2.4.11). Keep it equal
 * to the 1rem in globals.css's scroll-padding-bottom (the "below lg" block);
 * change one, change both.
 */
const BAR_CLEARANCE = 16;

/**
 * Below lg, nudges a focused control up until it clears the tab bar by 16px.
 * Scroll padding covers controls the browser has to scroll to; Chrome leaves
 * one that is already inside the viewport where it is, even when it sits in
 * the band just above the bar. A tall control never has its top pushed under
 * the sticky header.
 */
function useFocusClearsTabBar(bar: RefObject<HTMLElement | null>, header: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      if (!window.matchMedia("(width < 64rem)").matches) return;
      const el = e.target;
      if (!(el instanceof HTMLElement) || !el.closest("#portal-content") || !bar.current) return;
      const box = el.getBoundingClientRect();
      const need = box.bottom - (bar.current.getBoundingClientRect().top - BAR_CLEARANCE);
      const room = box.top - (header.current?.getBoundingClientRect().bottom ?? 0) - BAR_CLEARANCE;
      const by = Math.min(need, room);
      // No behavior option on purpose: the scroll follows the CSS scroll-behavior,
      // smooth by default and auto under prefers-reduced-motion (globals.css,
      // pinned by src/app/reduced-motion.test.ts).
      if (by > 0) window.scrollBy({ top: by });
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [bar, header]);
}

/**
 * True while the box overflows and there's more below its fold: on scroll,
 * on window resize, and when its size changes. Drives the sidebar's fade.
 */
function useMoreBelow(box: RefObject<HTMLElement | null>): boolean {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => setMore(hasMoreBelow(el));
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    // The box, and the one wrapper holding everything that scrolls: a late font or a
    // wrapped row can change scrollHeight without resizing the box itself.
    observer?.observe(el);
    const content = el.querySelector(":scope > [data-scroll-content]");
    if (content) observer?.observe(content);
    return () => {
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      observer?.disconnect();
    };
  }, [box]);
  return more;
}

const TAB =
  "relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-tab";

/**
 * The bar over the current tab. Burgundy, not gold: gold is 1.86:1 on this
 * white bar. Decorative: aria-current and the bold label carry the state.
 */
function TabMark({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute inset-x-4 top-0 h-0.5 origin-center rounded-full bg-burgundy transition-transform duration-200 ease-standard motion-reduce:transition-none ${
        active ? "scale-x-100" : "scale-x-0"
      }`}
    />
  );
}

/**
 * The tab bar's More button and the sheet it opens above the bar. The sheet
 * follows the button in the DOM, so Tab runs forward into it; opening moves
 * focus to its first item. Escape, a tap on the backdrop and choosing an item
 * close it and return focus to the button. A route change closes it too.
 */
function MoreTab({ items, path, unread }: { items: readonly NavItem[]; path: string; unread: UnreadFlags }) {
  // Remembers the path the sheet was opened on. Any navigation clears it during
  // render, so coming Back to that path doesn't reopen the sheet.
  const [openOn, setOpenOn] = useState<string | null>(null);
  if (openOn !== null && openOn !== path) setOpenOn(null);
  const open = openOn === path;
  const sheetId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const firstItem = useRef<HTMLAnchorElement>(null);
  const current = items.some((i) => isNavActive(i.href, path));
  const moreUnread = items.some((i) => hasUnread(i.key, unread));

  const close = useCallback(() => {
    setOpenOn(null);
    button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    firstItem.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (items.length === 0) return null;
  return (
    <li className="flex-1">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? sheetId : undefined}
        data-current={current ? "true" : undefined}
        onClick={() => setOpenOn((p) => (p === path ? null : path))}
        className={`${TAB} ${FOCUS} ${current || open ? "font-semibold text-burgundy" : "text-subtext"}`}
      >
        <TabMark active={current} />
        <span className="relative inline-flex">
          <NavIcon name="more" className="h-6 w-6" />
          {moreUnread ? <UnreadDot ring={RING_WHITE} /> : null}
        </span>
        More
        {moreUnread ? NEW_ITEMS : null}
      </button>
      {open ? (
        <>
          <div aria-hidden="true" data-more-backdrop className="fixed inset-0 -z-10 bg-navy/20" onClick={close} />
          <div
            id={sheetId}
            role="region"
            aria-label="More sections"
            className="absolute inset-x-0 bottom-full border-t border-silver bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(19,21,55,0.08)]"
          >
            <ul className="grid gap-1">
              {items.map((item, index) => {
                const active = isNavActive(item.href, path);
                return (
                  <li key={item.key}>
                    <Link
                      ref={index === 0 ? firstItem : undefined}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={close}
                      className={`flex min-h-12 items-center gap-3 rounded-md px-3 text-nav ${FOCUS} ${
                        active ? "bg-offwhite font-semibold text-burgundy" : "text-navy"
                      }`}
                    >
                      <NavGlyph item={item} unread={hasUnread(item.key, unread)} className="h-6 w-6" ring={RING_WHITE} />
                      {item.label}
                      {hasUnread(item.key, unread) ? NEW_ITEMS : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 border-t border-silver px-3 pt-3">
              <FollowKingsway tone="light" />
            </div>
          </div>
        </>
      ) : null}
    </li>
  );
}

/**
 * Signed-in frame: a navy sidebar from the lg breakpoint, and a top bar plus
 * bottom tab bar below it. The bar holds four tabs; the rest sit under More.
 * Admin shows only for admins, Plans only for leadership and ministry leads.
 */
export function PortalShell({ isAdmin, plans = false, unread = NO_UNREAD, children, currentPath }: Props) {
  const routerPath = usePathname();
  const path = currentPath ?? routerPath ?? "";
  // Fixture previews (dev only) show Sign out but never call the server.
  const preview = (routerPath ?? "").startsWith("/portal/preview");
  const items = navItems({ admin: isAdmin, plans });
  const { tabs, more } = mobileTabs(items);
  const barRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  useFocusClearsTabBar(barRef, headerRef);
  const middleRef = useRef<HTMLDivElement>(null);
  const moreBelow = useMoreBelow(middleRef);

  return (
    <div data-portal-shell="" className="min-h-screen bg-offwhite text-darktext">
      <a
        href="#portal-content"
        className={`sr-only z-50 rounded bg-gold px-4 py-2 font-semibold text-navy focus:not-sr-only focus:fixed focus:left-4 focus:top-4 ${FOCUS_ON_NAVY}`}
      >
        Skip to content
      </a>

      {/*
        Desktop sidebar. The brand and the account row (My account, Sign out) are pinned;
        on short windows only the middle (sections and Follow Kingsway) scrolls, and its
        padding keeps the gold focus ring inside the scroll box.
      */}
      <aside className="fixed bottom-0 left-0 top-[var(--view-as-bar,var(--view-as-bar-default,0px))] hidden w-64 flex-col bg-navy px-5 py-6 lg:flex">
        <div className="flex-none">
          <Wordmark />
          <PortalClock look="sidebar" />
          <div className="mt-6 h-px bg-linear-to-r from-gold via-gold/40 to-transparent" aria-hidden="true" />
        </div>
        <div ref={middleRef} className="-mx-5 mt-2 flex min-h-0 flex-1 flex-col overflow-y-auto scroll-pb-10 px-5 py-4">
          <div data-scroll-content="" className="flex flex-1 flex-col">
            <nav aria-label="Portal" className="flex-1">
              <ul className="space-y-1">
                {items.map((item) => {
                  const active = isNavActive(item.href, path);
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`group relative flex min-h-11 items-center gap-3 rounded-md px-3 text-nav ${FOCUS_ON_NAVY} ${
                          active ? "bg-white/10 font-semibold text-white" : "text-white/70 hover:text-white"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-2 left-0 w-1 origin-center rounded-full bg-gold transition-transform duration-200 ease-standard ${
                            active ? "scale-y-100" : "scale-y-0"
                          }`}
                        />
                        <NavGlyph item={item} unread={hasUnread(item.key, unread)} className="h-5 w-5" ring={active ? RING_NAVY_ACTIVE : RING_NAVY} />
                        {item.label}
                        {hasUnread(item.key, unread) ? NEW_ITEMS : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <div className="mt-4 border-t border-white/10 pt-4">
              <FollowKingsway tone="onNavy" />
            </div>
          </div>
          {/*
            A 24px fade at the fold says there’s more below; it goes once the end is reached. Opacity only.
            The fade shows only when content passes under it, so a lit rule at the fold (over the account
            row’s white/10 line) carries the cue when the fold falls between items.
          */}
          <div
            aria-hidden="true"
            data-scroll-fade=""
            className={`pointer-events-none sticky -bottom-4 -mx-5 -mt-6 h-6 shrink-0 bg-linear-to-t from-navy to-transparent transition-opacity duration-200 ease-standard ${
              moreBelow ? "opacity-100" : "opacity-0"
            }`}
          >
            <div data-fold-cue="" className="absolute inset-x-5 bottom-0 h-px bg-white/25" />
          </div>
        </div>
        <div className="flex flex-none items-center justify-between border-t border-white/10 pt-4">
          <Link href="/portal/account" className={`inline-flex min-h-11 items-center rounded px-3 text-sm font-semibold text-white/80 hover:text-gold ${FOCUS_ON_NAVY}`}>
            My account
          </Link>
          <SignOutButton look="onNavy" preview={preview} />
        </div>
      </aside>

      {/* Mobile top bar. Sign out lives on the Account page (and the desktop sidebar). */}
      <header ref={headerRef} data-portal-header className="sticky top-[var(--view-as-bar,var(--view-as-bar-default,0px))] z-30 flex items-center justify-between bg-navy px-4 pb-3 pt-[max(0.75rem,var(--shell-safe-top,env(safe-area-inset-top)))] lg:hidden">
        <Wordmark />
        <div className="flex items-center gap-3">
          <PortalClock look="bar" />
          <Link href="/portal/account" className={`inline-flex min-h-11 items-center rounded px-2 text-sm font-semibold text-white/80 hover:text-gold ${FOCUS_ON_NAVY}`}>
            Account
          </Link>
        </div>
      </header>

      {/* The page's one main landmark: portal screens render without their own. */}
      <main id="portal-content" tabIndex={-1} className="pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none lg:pb-0 lg:pl-64">
        {children}
      </main>

      {/* Mobile tab bar */}
      <nav
        ref={barRef}
        aria-label="Portal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-silver bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(19,21,55,0.08)] lg:hidden"
      >
        <ul className="relative flex">
          {tabs.map((item) => {
            const active = isNavActive(item.href, path);
            return (
              <li key={item.key} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`${TAB} ${FOCUS} ${active ? "font-semibold text-burgundy" : "text-subtext"}`}
                >
                  <TabMark active={active} />
                  <NavGlyph item={item} unread={hasUnread(item.key, unread)} className="h-6 w-6" ring={RING_WHITE} />
                  {item.label}
                  {hasUnread(item.key, unread) ? NEW_ITEMS : null}
                </Link>
              </li>
            );
          })}
          <MoreTab items={more} path={path} unread={unread} />
        </ul>
      </nav>
    </div>
  );
}
