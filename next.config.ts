import type { NextConfig } from "next";
import path from "node:path";

const isDesktopBuild = process.env.FORTEACHER_DESKTOP_BUILD === "1";

const nextConfig: NextConfig = {
  ...(isDesktopBuild ? {
    output: "standalone" as const,
    outputFileTracingRoot: path.resolve(process.cwd()),
  } : {}),
  images: {
    ...(isDesktopBuild ? { unoptimized: true } : {}),
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'images.pexels.com',
      },
      {
        protocol: 'https',
        hostname: 'me7aitdbxq.ufs.sh',
      },
    ],
  },
};

export default nextConfig;
