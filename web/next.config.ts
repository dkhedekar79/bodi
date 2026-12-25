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
    const app = "account|challenges|dashboard|devices|feedback|lockin|login|onboarding|planner|privacy|profile|progress|review|signup|terms|welcome";
    const keep = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
    return [
      ...[`/:page(${app})`, `/:page(${app})/:rest*`].map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex" }] })),
      // The film's files carry their content hash as ?v=, so a browser can keep them for good. Fonts never change.
      { source: "/film/:path*", has: [{ type: "query" as const, key: "v" }], headers: keep },
      { source: "/fonts/:path*", headers: keep },
      // The landscape layers: give a changed picture a new file name.
      { source: "/alpine/:path*", headers: keep },
    ];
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
