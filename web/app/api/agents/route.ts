import { requireUser } from "@/lib/accounts";
import { agentsFor, decide, markSeen, removeAgent, setAuto, shareBusy } from "@/lib/agents";
import { isUuid } from "@/lib/core-ids";
import { HttpError, json, rateLimit, readJson, route } from "@/lib/http";
import { needsLatestSchema } from "@/lib/latest-schema";

const DECISIONS = { add: "added", dismiss: "dismissed", back: "waiting" } as const;

/** The agents someone let in, and what those agents sent. */
export const GET = route(async (req) => json(await agentsFor((await requireUser(req)).id)));

export const POST = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `agents:${user.id}`, 120, 60_000);
  const body = await readJson(req, 40_000);
  const { action } = body;
  await needsLatestSchema(async () => {
    if (action === "busy") return shareBusy(user.id, body.spans, body.timezone);
    if (action === "disconnect" || action === "auto") {
      if (!isUuid(body.id)) throw new HttpError(400, "invalid_agent");
      return action === "auto" ? setAuto(user.id, body.id, body.auto === true) : removeAgent(user.id, body.id);
    }
    const ids = Array.isArray(body.ids) ? body.ids : [];
    if (!ids.length || ids.length > 100 || !ids.every(isUuid)) throw new HttpError(400, "invalid_items");
    if (action === "seen") return markSeen(user.id, ids);
    if (typeof action !== "string" || !Object.hasOwn(DECISIONS, action)) throw new HttpError(400, "invalid_action");
    return decide(user.id, ids, DECISIONS[action as keyof typeof DECISIONS]);
  });
  return json(action === "busy" ? { ok: true } : await agentsFor(user.id));
});
