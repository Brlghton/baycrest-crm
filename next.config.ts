import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Private, always-fresh lead data. Do not prerender it into a static shell.
  experimental: {
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
