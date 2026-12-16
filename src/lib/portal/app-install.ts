import type { Metadata, Viewport } from "next";
import { SITE_FAVICON } from "@/lib/site-icons";

// The portal installs to a phone's home screen as "KCLC Staff". Everything
// lives outside /portal on purpose: src/proxy.ts gates /portal/*, and the
// browser fetches the manifest and icons without the staff session.
// The icons are built by scripts/make-staff-icons.py from the supplied logo.
const NAVY = "#131430";

export const STAFF_APP = {
  manifest: "/kclc-staff.webmanifest",
  appleTouchIcon: "/staff-app/apple-touch-icon.png",
} as const;

export const portalInstallMetadata: Pick<Metadata, "manifest" | "icons" | "appleWebApp"> = {
  manifest: STAFF_APP.manifest,
  icons: {
    icon: SITE_FAVICON,
    apple: STAFF_APP.appleTouchIcon,
  },
  appleWebApp: {
    capable: true,
    title: "KCLC Staff",
    statusBarStyle: "default",
  },
};

export const portalViewport: Pick<Viewport, "themeColor"> = {
  themeColor: NAVY,
};
