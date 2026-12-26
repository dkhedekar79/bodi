import { json, readJson, route, options, rateLimit, HttpError } from "@/lib/http";
import { authenticate } from "@/lib/core";
import { interactiveProviders, interactiveReply } from "@/lib/interactive-providers";
import { CHECK_PROMPT, cleanAsk, cleanCheck, DECIDE_PROMPT, parseAnswer, parseFits } from "@/lib/unlock";

export const OPTIONS = options;
export const maxDuration = 35;

// Someone asks Bodi to open a site for a while, and later: is this page what they asked for? Nothing here is stored or logged.
export const POST = route(async (req) => {
  rateLimit(req, "unlock", 40, 60_000);
  await authenticate(req, "extension");
  const body = await readJson(req);
  const check = body.op === "check";
  const ask = cleanAsk(body), page = cleanCheck(body);
  if (check ? !page.reason || !page.title : !ask.wants || !ask.site) throw new HttpError(400, "reason_required");
  for (const provider of interactiveProviders()) {
    try {
      const { content } = await interactiveReply(provider, check ? CHECK_PROMPT : DECIDE_PROMPT, check ? page : ask, "plan");
      return json(check ? { fits: parseFits(content) } : parseAnswer(content, ask.minutesAsked));
    } catch { console.warn("unlock_provider_fallback", provider.name); }
  }
  throw new HttpError(503, "ai_unavailable");
});
