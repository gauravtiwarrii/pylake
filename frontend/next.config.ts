import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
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
