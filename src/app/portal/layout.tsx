import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Staff Portal | Kingsway Community Life Centre",
  robots: { index: false, follow: false },
};

// Minimal shell for now. The real portal shell arrives in a later task.
export default function PortalLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-[#F5F5F0] text-[#131537]">{children}</div>;
}
