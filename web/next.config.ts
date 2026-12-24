import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The old guest playground and setup wizard became the dashboard and onboarding.
  async redirects() {
    return [
      { source: "/focus", destination: "/dashboard", permanent: false },
      { source: "/setup", destination: "/onboarding", permanent: false },
    ];
  },
  // The app isn't public until launch, so keep its pages out of search results. The landing page and guides are in public/.
  async headers() {
    const app = "account|challenges|dashboard|devices|lockin|onboarding|orbit|planner|privacy|progress|terms";
    return [`/:page(${app})`, `/:page(${app})/:rest*`].map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex" }] }));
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
