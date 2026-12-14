"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { showsPortalShell } from "@/lib/portal/shell/nav";
import { PortalShell } from "./PortalShell";

/** Wraps signed-in screens in the shell; sign-in, pending, two-step and preview stay bare. */
export function PortalFrame({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  const pathname = usePathname();
  if (!showsPortalShell(pathname)) return <>{children}</>;
  return <PortalShell isAdmin={isAdmin}>{children}</PortalShell>;
}
