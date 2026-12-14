"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { isNavActive, navItems } from "@/lib/portal/shell/nav";
import { NavIcon } from "./NavIcon";
import { SignOutButton } from "./SignOutButton";

const FOCUS_ON_NAVY = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-navy";

type Props = {
  isAdmin: boolean;
  children: ReactNode;
  /** Overrides the router path for aria-current (the fixture preview uses it). */
  currentPath?: string;
};

function Wordmark() {
  return (
    <Link href="/portal" className={`flex items-center gap-3 rounded ${FOCUS_ON_NAVY}`}>
      <Image src="/logo-shield.png" alt="" width={40} height={40} className="h-10 w-10" />
      <span className="leading-tight">
        <span className="block font-[family-name:var(--font-display)] text-lg text-white">Kingsway</span>
        <span className="block text-tab font-semibold uppercase tracking-eyebrow text-gold">Staff Portal</span>
      </span>
    </Link>
  );
}

/**
 * Signed-in frame: a navy sidebar from the lg breakpoint, and a top bar plus
 * bottom tab bar below it. The Admin tab shows only for admins.
 */
export function PortalShell({ isAdmin, children, currentPath }: Props) {
  const routerPath = usePathname();
  const path = currentPath ?? routerPath ?? "";
  const items = navItems(isAdmin);

  return (
    <div data-portal-shell="" className="min-h-screen bg-offwhite text-darktext">
      <a
        href="#portal-content"
        className="sr-only z-50 rounded bg-gold px-4 py-2 font-semibold text-navy focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-navy px-5 py-6 lg:flex">
        <Wordmark />
        <div className="mt-6 h-px bg-linear-to-r from-gold via-gold/40 to-transparent" aria-hidden="true" />
        <nav aria-label="Portal" className="mt-6 flex-1">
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
                    <NavIcon name={item.key} className="h-5 w-5 shrink-0" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="flex items-center justify-between border-t border-white/10 pt-4">
          <Link href="/portal/account" className={`inline-flex min-h-11 items-center rounded px-3 text-sm font-semibold text-white/80 hover:text-gold ${FOCUS_ON_NAVY}`}>
            My account
          </Link>
          <SignOutButton look="onNavy" />
        </div>
      </aside>

      {/* Mobile top bar. Sign out lives on the Account page (and the desktop sidebar). */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-navy px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:hidden">
        <Wordmark />
        <Link href="/portal/account" className={`inline-flex min-h-11 items-center rounded px-2 text-sm font-semibold text-white/80 hover:text-gold ${FOCUS_ON_NAVY}`}>
          Account
        </Link>
      </header>

      {/* The page's one main landmark: portal screens render without their own. */}
      <main id="portal-content" tabIndex={-1} className="pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none lg:pb-0 lg:pl-64">
        {children}
      </main>

      {/* Mobile tab bar */}
      <nav
        aria-label="Portal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-silver bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(19,21,55,0.08)] lg:hidden"
      >
        <ul className="flex">
          {items.map((item) => {
            const active = isNavActive(item.href, path);
            return (
              <li key={item.key} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-tab ${FOCUS} ${
                    active ? "font-semibold text-burgundy" : "text-subtext"
                  }`}
                >
                  {/* Burgundy, not gold: gold is 1.86:1 on this white bar. */}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-4 top-0 h-0.5 origin-center rounded-full bg-burgundy transition-transform duration-200 ease-standard ${
                      active ? "scale-x-100" : "scale-x-0"
                    }`}
                  />
                  <NavIcon name={item.key} className="h-6 w-6" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
