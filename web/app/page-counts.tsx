"use client";
import { Analytics } from "@vercel/analytics/next";

// Addresses can carry task names (?task=) and group invites (?invite=), so only the page itself is counted.
export const PageCounts = () => <Analytics beforeSend={(event) => ({ ...event, url: event.url.split(/[?#]/)[0] })} />;
