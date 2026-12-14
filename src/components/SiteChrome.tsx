"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

function isPortalPath(pathname: string | null): boolean {
  return pathname === "/portal" || Boolean(pathname?.startsWith("/portal/"));
}

/** Renders the public site chrome (nav, footer) everywhere except the staff portal. */
export default function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isPortalPath(pathname)) return null;
  return <>{children}</>;
}

/**
 * The public site's <main>. The portal supplies its own (PortalShell, or
 * AuthCard on bare screens), so it renders children bare there.
 */
export function SiteMain({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isPortalPath(pathname)) return <>{children}</>;
  return <main>{children}</main>;
}

/**
 * The 404 page's landmark. On the portal nothing else supplies a <main> (no
 * shell wraps a 404), so it renders one; elsewhere SiteMain already has.
 */
export function NotFoundMain({ children, className }: { children: ReactNode; className?: string }) {
  const pathname = usePathname();
  return isPortalPath(pathname) ? <main className={className}>{children}</main> : <div className={className}>{children}</div>;
}
