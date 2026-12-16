import type { Metadata } from "next";
import { Carlito, Inter } from "next/font/google";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import SiteChrome, { SiteMain } from "@/components/SiteChrome";
import ScrollToTop from "@/components/ScrollToTop";
import MotionProvider from "@/components/MotionProvider";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { SITE_FAVICON } from "@/lib/site-icons";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

// Calibri's metric-compatible twin (OFL), for devices without Calibri. See --font-body.
const carlito = Carlito({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  variable: "--font-carlito",
});

export const metadata: Metadata = {
  title: "Kingsway Community Life Centre",
  description:
    "Loving You Back to Life & Destiny. Join us every Sunday at 10:00 AM at 73 Alness Street, North York, ON.",
  keywords: [
    "church",
    "North York",
    "Toronto",
    "Pastor Richard Brown",
    "Kingsway Community Life Centre",
    "KCLC",
  ],
  icons: {
    icon: SITE_FAVICON,
    apple: "/apple-icon.png",
  },
  openGraph: {
    title: "Kingsway Community Life Centre",
    description: "Loving You Back to Life & Destiny",
    type: "website",
    url: "https://kclcministries.org",
    images: [
      {
        url: "/kclc_logo2.png",
        alt: "Kingsway Community Life Centre",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${carlito.variable}`}>
      <head>
        {/* Without JavaScript the scroll fade-ins never run; show their content in place. */}
        <noscript>
          <style>{"[data-fade]{opacity:1!important;transform:none!important}"}</style>
        </noscript>
      </head>
      <body className="antialiased">
        <MotionProvider>
          <SiteChrome>
            <Navigation />
          </SiteChrome>
          <SiteMain>{children}</SiteMain>
          <SiteChrome>
            <Footer />
          </SiteChrome>
          <SiteChrome>
            <ScrollToTop />
            {/* Church Center's giving modal serves the public Give links; the portal never loads it. */}
            <Script src="https://js.churchcenter.com/modal/v1" strategy="afterInteractive" />
          </SiteChrome>
        </MotionProvider>
        <Analytics />
      </body>
    </html>
  );
}
