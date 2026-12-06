import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Staff email-signature builder: static page in public/, kept out of the nav and noindexed.
  async rewrites() {
    return [{ source: "/signature", destination: "/signature.html" }];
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
