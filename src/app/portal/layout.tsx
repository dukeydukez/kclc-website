import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { PortalFrame } from "@/components/portal/PortalFrame";
import { loadIsAdmin } from "@/lib/portal/shell/load";

export const metadata: Metadata = {
  title: "Staff Portal | Kingsway Community Life Centre",
  robots: { index: false, follow: false },
};

// Access is decided in src/proxy.ts. This layout only chooses the frame:
// signed-in screens get the shell, and the Admin tab needs can_administer().
export default async function PortalLayout({ children }: { children: ReactNode }) {
  // Per-request: opt out of prerendering before the session lookup, so the
  // lookup's error handling never swallows Next's dynamic-rendering signal.
  await connection();
  const isAdmin = await loadIsAdmin();
  return (
    <div data-portal="" className="min-h-screen bg-offwhite text-navy">
      <PortalFrame isAdmin={isAdmin}>{children}</PortalFrame>
    </div>
  );
}
