import { NextResponse, type NextRequest } from "next/server";

// Cheap routing by cookie presence only. Every API call still checks the workspace for real,
// and app pages send you to /onboarding if the cookie turns out to be stale.
// Until launch the public site is only the waitlist: app pages send strangers to the landing page, and
// /onboarding works for people who know it but is linked from nowhere public.
export function proxy(req: NextRequest) {
  // Only page visits are routed. Clerk posts to the current page to clear its cache while logging out.
  if (req.method !== "GET" && req.method !== "HEAD") return NextResponse.next();
  const known = req.cookies.has("bodi_auth");
  const home = req.nextUrl.pathname === "/";
  if (known && !home) return NextResponse.next();
  const url = req.nextUrl.clone();
  // The landing page: a copy of bodi-site/, made by scripts/sync-landing.mjs.
  if (home && !known) {
    url.pathname = "/landing.html";
    return NextResponse.rewrite(url);
  }
  url.pathname = known ? "/dashboard" : "/";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/", "/dashboard/:path*", "/lockin/:path*", "/account/:path*", "/planner/:path*", "/progress/:path*", "/profile/:path*", "/devices/:path*"] };
