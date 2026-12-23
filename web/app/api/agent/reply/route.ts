import { db } from "@/lib/db";
import { json, readJson, route, options, rateLimit, HttpError } from "@/lib/http";
import { authenticate, feed } from "@/lib/core";
import { isInteractiveEngine } from "@/lib/interactive-providers";
import { MAX_REPLY_CHARS } from "@/lib/agent-tools";

export const OPTIONS = options;

// The extension reports the agent's final reply, which lands in the activity feed and the lock-in chat.
export const POST = route(async (req) => {
  rateLimit(req, "agentreply", 30, 60_000);
  const a = await authenticate(req, "extension");
  const body = await readJson(req, 16_000);
  // Keep line breaks (one link per line); squash other runs of spaces.
  const reply = typeof body.reply === "string" ? body.reply.replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_REPLY_CHARS) : "";
  if (!reply) throw new HttpError(400, "reply_required");
  const goal = typeof body.goal === "string" ? body.goal.slice(0, 300) : undefined;
  const steps = Number.isInteger(body.steps) ? Math.min(Number(body.steps), 50) : undefined;
  const engine = body.engine === "nebius" || isInteractiveEngine(body.engine) ? body.engine : "rules";
  const commandId = typeof body.commandId === "string" && body.commandId.length <= 64 ? body.commandId : null;
  let source = "popup";
  if (commandId) {
    const c = await db().getCommand(a.session.id, commandId);
    if (!c || c.type !== "agent_task") throw new HttpError(404, "command_not_found");
    source = c.source;
  }
  await feed(a.session.id, "agent_reply", { reply, goal, steps, engine, source, commandId });
  return json({ ok: true });
});
