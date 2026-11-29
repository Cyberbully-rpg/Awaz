import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL || "http://backend:8000";

const nextConfig: NextConfig = {
  output: "standalone",
  // Hides the floating development badge during demos.
  devIndicators: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
  experimental: {
    // Tier 2 calls can take several seconds.
    proxyTimeout: 30000,
  },
};

export default nextConfig;
