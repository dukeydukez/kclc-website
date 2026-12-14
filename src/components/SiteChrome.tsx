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
