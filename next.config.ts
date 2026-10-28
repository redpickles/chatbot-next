import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Hide the Next.js dev-tools badge (the "N" in the bottom-left corner).
  // It only ever shows in `next dev` anyway; production builds never include it.
  devIndicators: false,
};

export default nextConfig;
