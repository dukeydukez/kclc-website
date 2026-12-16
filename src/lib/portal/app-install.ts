import type { Metadata, Viewport } from "next";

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
    icon: "/icon.png",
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

// Reads width and height from a PNG's IHDR chunk. Used by the tests to prove
// each icon file is the size the manifest claims.
export function PNG_SIZE(bytes: Buffer): { width: number; height: number } {
  const signature = "89504e470d0a1a0a";
  if (bytes.subarray(0, 8).toString("hex") !== signature) {
    throw new Error("Not a PNG file");
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
