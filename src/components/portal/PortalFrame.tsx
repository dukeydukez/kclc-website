"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { shellAccess } from "@/lib/portal/shell/actions";
import { type ShellViewer, showsPortalShell } from "@/lib/portal/shell/nav";
import { PortalShell } from "./PortalShell";

const NONE: ShellViewer = { admin: false, plans: false };

/**
 * Keeps the Admin and Plans tabs true to current access. The layout's value is
 * fresh on a full load, but layouts don't re-render on client navigation, so
 * each later navigation asks the server again.
 */
function useShellViewer(initial: ShellViewer, pathname: string | null, inShell: boolean): ShellViewer {
  const [viewer, setViewer] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const firstPath = useRef(pathname);

  // Compare by value: the layout sends a new object on every render. A new
  // layout value resets the viewer during render, not in an effect.
  if (initial.admin !== seen.admin || initial.plans !== seen.plans) {
    setSeen(initial);
    setViewer(initial);
  }

  useEffect(() => {
    if (!inShell || pathname === firstPath.current) return;
    firstPath.current = null;
    let live = true;
    shellAccess()
      .then((next) => {
        if (live) setViewer(next);
      })
      .catch(() => {
        if (live) setViewer(NONE);
      });
    return () => {
      live = false;
    };
  }, [pathname, inShell]);

  return viewer;
}

/** Wraps signed-in screens in the shell; sign-in, pending, two-step and preview stay bare. */
export function PortalFrame({ viewer, children }: { viewer: ShellViewer; children: ReactNode }) {
  const pathname = usePathname();
  const inShell = showsPortalShell(pathname);
  const current = useShellViewer(viewer, pathname, inShell);
  if (!inShell) return <>{children}</>;
  return (
    <PortalShell isAdmin={current.admin} plans={current.plans}>
      {children}
    </PortalShell>
  );
}
