import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { PortalFrame } from "@/components/portal/PortalFrame";
import { pushEnabled } from "@/lib/portal/env";
import { portalInstallMetadata, portalViewport } from "@/lib/portal/app-install";
import { loadShellViewer } from "@/lib/portal/shell/load";

export const metadata: Metadata = {
  title: "Staff Portal | Kingsway Community Life Centre",
  robots: { index: false, follow: false },
  ...portalInstallMetadata,
};

export const viewport: Viewport = portalViewport;

// Access is decided in src/proxy.ts. This layout only chooses the frame:
// signed-in screens get the shell; the Admin tab needs can_administer() and
// the Plans tab needs leadership or a ministry lead.
export default async function PortalLayout({ children }: { children: ReactNode }) {
  // Per-request: opt out of prerendering before the session lookup, so the
  // lookup's error handling never swallows Next's dynamic-rendering signal.
  await connection();
  const viewer = await loadShellViewer();
  return (
    <div data-portal="" className="min-h-screen bg-offwhite text-navy">
      <PortalFrame viewer={viewer} pushEnabled={pushEnabled()}>{children}</PortalFrame>
    </div>
  );
}
