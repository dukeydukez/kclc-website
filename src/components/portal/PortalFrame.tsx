"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { adminAccess } from "@/lib/portal/shell/actions";
import { showsPortalShell } from "@/lib/portal/shell/nav";
import { PortalShell } from "./PortalShell";

/**
 * Keeps the Admin tab true to current access. The layout's value is fresh on
 * a full load, but layouts don't re-render on client navigation, so each later
 * navigation asks the server again.
 */
function useAdminTab(isAdmin: boolean, pathname: string | null, inShell: boolean): boolean {
  const [admin, setAdmin] = useState(isAdmin);
  const firstPath = useRef(pathname);

  useEffect(() => setAdmin(isAdmin), [isAdmin]);

  useEffect(() => {
    if (!inShell || pathname === firstPath.current) return;
    firstPath.current = null;
    let live = true;
    adminAccess()
      .then((next) => {
        if (live) setAdmin(next);
      })
      .catch(() => {
        if (live) setAdmin(false);
      });
    return () => {
      live = false;
    };
  }, [pathname, inShell]);

  return admin;
}

/** Wraps signed-in screens in the shell; sign-in, pending, two-step and preview stay bare. */
export function PortalFrame({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const inShell = showsPortalShell(pathname);
  const admin = useAdminTab(isAdmin, pathname, inShell);
  if (!inShell) return <>{children}</>;
  return <PortalShell isAdmin={admin}>{children}</PortalShell>;
}
