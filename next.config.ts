import type { NextConfig } from "next";
import { portalSupabaseUrlOrUndefined } from "./src/lib/portal/env";
import { securityHeaderRules } from "./src/lib/portal/security-headers";

const nextConfig: NextConfig = {
  // Staff email-signature builder: static page in public/, kept out of the nav and noindexed.
  async rewrites() {
    return [{ source: "/signature", destination: "/signature.html" }];
  },
  // Portal CSP and nosniff; SAMEORIGIN framing sitewide (src/lib/portal/security-headers.ts).
  async headers() {
    return securityHeaderRules({
      supabaseUrl: portalSupabaseUrlOrUndefined(),
      dev: process.env.NODE_ENV === "development",
    });
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
    ],
  },
};

export default nextConfig;
