import { requireUser } from "@/lib/accounts";
import { HttpError, json, rateLimit, readJson, route } from "@/lib/http";
import { interactiveProviders, interactiveReply, stripVoiceTags } from "@/lib/interactive-providers";
import { parseParts, ruleParts, SPLIT_PROMPT } from "@/lib/split-task";

export const maxDuration = 35;

// Only the name of the job is sent. Nothing is saved until the person accepts the parts.
export const POST = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `split:${user.id}`, 10, 60_000);
  const body = await readJson(req, 2048);
  const task = typeof body.task === "string" ? body.task.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (!task) throw new HttpError(400, "task_required");
  for (const provider of interactiveProviders()) {
    try {
      const { content } = await interactiveReply(provider, SPLIT_PROMPT, { job: task }, "plan");
      return json({ parts: parseParts(stripVoiceTags(content)), engine: provider.name });
    } catch { console.warn("split_provider_fallback", provider.name); }
  }
  return json({ parts: ruleParts(task), engine: "rules" });
});
