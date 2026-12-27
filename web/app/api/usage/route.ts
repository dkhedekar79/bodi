import { json, route, options, rateLimit, HttpError } from "@/lib/http";
import { requireUser } from "@/lib/accounts";
import { authenticate } from "@/lib/core";
import { launchTime } from "@/lib/billing";
import { bearer } from "@/lib/auth";
import { elevenLabsUsage } from "@/lib/usage";

export const OPTIONS = options;
export const maxDuration = 20;

/**
 * What the AI has used and cost, for everyone on this site together. For the website's Settings (cookie)
 * and the paired extension's (token). Before launch only testers get in; it goes away by itself on launch
 * day (BODI_LAUNCH), or before that with BODI_USAGE_PANEL=off, so users don't see what running it costs.
 */
export const GET = route(async (req) => {
  rateLimit(req, "usage", 20, 60_000);
  if (bearer(req)) await authenticate(req, "extension"); else await requireUser(req);
  if (process.env.BODI_USAGE_PANEL?.trim().toLowerCase() === "off" || (launchTime() ?? Infinity) <= Date.now()) throw new HttpError(404, "usage_off");
  // Today starts at midnight for the person asking, not for the server.
  const day = Math.floor(Date.now() / 1000), asked = Number(new URL(req.url).searchParams.get("dayStart"));
  const dayStart = Number.isInteger(asked) && asked <= day && day - asked <= 90_000 ? asked : day - (day % 86_400);
  return json(await elevenLabsUsage(dayStart));
});
