import { json, readJson, route, options, rateLimit, HttpError } from "@/lib/http";
import { authenticate } from "@/lib/core";
import { interactiveProviders, interactiveReply } from "@/lib/interactive-providers";
import { cleanItems, KINDS_PROMPT, parseKinds } from "@/lib/planner-kinds";

export const OPTIONS = options;
export const maxDuration = 35;

// Sorts calendar titles the extension's rules can't place. Titles are not stored or logged.
export const POST = route(async (req) => {
  rateLimit(req, "planner-kinds", 20, 60_000);
  await authenticate(req, "extension");
  const items = cleanItems((await readJson(req)).items);
  if (!items.length) throw new HttpError(400, "items_required");
  for (const provider of interactiveProviders()) {
    try {
      const { content } = await interactiveReply(provider, KINDS_PROMPT, { entries: Object.fromEntries(items.map((x, i) => [i, x])) }, "plan");
      return json({ kinds: parseKinds(content, items.length), engine: provider.name });
    } catch { console.warn("planner_kinds_provider_fallback", provider.name); }
  }
  throw new HttpError(503, "ai_unavailable");
});
