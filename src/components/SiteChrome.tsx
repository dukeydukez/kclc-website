"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Renders the public site chrome (nav, footer) everywhere except the staff portal. */
export default function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/portal")) return null;
  return <>{children}</>;
}
