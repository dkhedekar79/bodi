import { json, readJson, route, options, rateLimit, HttpError } from "@/lib/http";
import { authenticate } from "@/lib/core";
import { interactiveAgentTurn } from "@/lib/interactive-agent";
import { agentTurn, parseConversation, type AgentContext } from "@/lib/agent";
import { blindSteps, lockInActions, parseImages, parseSteps, type AgentTurn } from "@/lib/agent-tools";
import { interactiveProviders, isInteractiveEngine } from "@/lib/interactive-providers";
import { db } from "@/lib/db";
import { planForSession } from "@/lib/billing";
import { FREE } from "@/lib/plan";
import { connectorTurn } from "@/lib/connector-request";

const FREE_REQUESTS = FREE.setups + FREE.chats;
/** True once someone on Free has had today's requests (UTC days, like the AI Worker's). */
async function freeUsedUp(session: { id: string; user_id?: string | null }): Promise<boolean> {
  if ((await planForSession(session.user_id)).pro) return false;
  const today = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  return (await db().eventsForSessions([session.id], ["agent_reply"], today, FREE_REQUESTS)).length >= FREE_REQUESTS;
}

export const OPTIONS = options;
export const maxDuration = 40;

// One step of the Bodi agent loop. The paired extension sends the request and the tool calls it has
// already run (with results); we answer with the next allow-listed Chrome actions or a final reply.
export const POST = route(async (req) => {
  rateLimit(req, "agent", 60, 60_000);
  const a = await authenticate(req, "extension");
  // Room for one screenshot (about 1 MB of base64) on top of the step transcript.
  const body = await readJson(req, 1_600_000);
  const goal = typeof body.goal === "string" ? body.goal.replace(/\s+/g, " ").trim().slice(0, 1000) : "";
  if (!goal) throw new HttpError(400, "goal_required");
  const steps = parseSteps(body.steps);
  const images = parseImages(body.images, steps);
  const localTime = typeof body.localTime === "string" ? body.localTime.slice(0, 80) : null;
  const active = a.session.status === "active" || a.session.status === "break";
  const previousEngine = isInteractiveEngine(body.previousEngine) ? body.previousEngine : undefined;
  const commandId = typeof body.commandId === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(body.commandId) ? body.commandId : null;
  // Independent reads, together: each is a database round trip on every step of the agent loop.
  const [personality, command] = await Promise.all([
    db().personalityForSession(a.session.id),
    commandId ? db().getCommand(a.session.id, commandId) : null,
  ]);
  const context: AgentContext = { task: active ? a.session.task : null, status: a.session.status, localTime, personality };
  const respond = <T extends AgentTurn>(turn: T) => {
    if (turn.done) return json(turn);
    const { actions, ...details } = turn;
    return json({ ...details, ...lockInActions(goal, steps, actions, context.task ?? undefined) });
  };
  let useInteractive = body.commandId == null && body.source === "popup";
  if (useInteractive) {
    const conversation = parseConversation(body.conversation);
    if (conversation.length) context.conversation = conversation;
  }
  if (commandId) {
    const text = typeof command?.payload.text === "string" ? command.payload.text.replace(/\s+/g, " ").trim().slice(0, 1000) : null;
    useInteractive = command?.type === "agent_task" && text === goal;
  }
  // Free includes so many requests a day. A request that has started always finishes.
  if (!steps.length && (await freeUsedUp(a.session))) return json({ done: true, reply: `That’s your ${FREE_REQUESTS} for today on Free. They’re back tomorrow, or Pro has no daily limit. Your timer and blocking carry on as normal.`, engine: "rules", simulated: false, telemetry: null });
  // "Open from Drive: Biology Notes" is looked up with the person's own connection. Titles never go to the AI.
  const connector = await connectorTurn(goal, steps, a.session.user_id);
  if (connector) return json({ ...connector, engine: "rules", simulated: false, telemetry: null });
  const interactive = useInteractive && (previousEngine || (!steps.length && interactiveProviders().length));
  return respond(interactive ? await interactiveAgentTurn(goal, steps, context, previousEngine, images) : await agentTurn(goal, blindSteps(steps), context));
});
