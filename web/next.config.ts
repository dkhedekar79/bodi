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
    const app = "account|challenges|connect|dashboard|devices|feedback|lockin|login|onboarding|planner|privacy|profile|progress|review|signup|terms|welcome";
    const keep = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
    return [
      ...[`/:page(${app})`, `/:page(${app})/:rest*`].map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex" }] })),
      // Nobody else's page may show these inside itself and trick someone into pressing yes.
      ...["/connect", "/account"].map((source) => ({ source, headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }, { key: "X-Frame-Options", value: "DENY" }] })),
      // The painted scenes keep their names, so a browser checks them again after a day. Fonts never change.
      { source: "/scenes/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/film/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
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
