import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Vercel services do not serve the /_next/image optimizer, so images are sent as they are.
  images: { unoptimized: true },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "pylake.vercel.app" }],
        destination: "https://pylake.hellogaurav.me/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
