import "server-only";
// Bodi as a Model Context Protocol server: one JSON message in, one out, nothing kept between them. Speaks the 2026-07-28 version and,
// for apps that haven't moved yet, the ones before it that begin with "initialize".
import { addSteps, busyTimes, leaveNote, planForAgent, type AgentRow } from "./agents";
import { HttpError } from "./http";

export const CURRENT = "2026-07-28";
const OLDER = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SERVER = { name: "bodi", title: "Bodi", version: "1.0.0" };
const META = "io.modelcontextprotocol/";
const INSTRUCTIONS = "Bodi keeps one person focused. You can see when they are busy and what is on their list, suggest steps for their plan and leave a note. "
  + "Suggestions wait for their yes unless they told Bodi to let yours straight in, so say so and don't assume a step was added. Suggest few, small, concrete steps of 5 to 90 minutes. "
  + "Leave them alone while focusingUntil is set, unless they asked you for something.";

const str = (description: string) => ({ type: "string", description });
const TOOLS = [
  { name: "when_busy", title: "When they're busy", description: "Busy times for the coming days as start and end only, whether they're in a focus block right now, and their time zone. Event names are never included.",
    inputSchema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 14, description: "How many days ahead. 7 if left out." } }, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "read_plan", title: "Read the task list", description: "Tasks on their list with length, start time and deadline, and what they answered to your earlier suggestions.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: "suggest_tasks", title: "Suggest steps", description: "Suggest 1 to 10 steps for their plan. They wait for the person's yes in Bodi, unless the person lets yours straight in; the answer says which.",
    inputSchema: { type: "object", required: ["tasks"], additionalProperties: false, properties: { tasks: { type: "array", minItems: 1, maxItems: 10, items: { type: "object", required: ["task"], additionalProperties: false, properties: {
      task: str("What to do, as a short action. Up to 200 characters."), minutes: { type: "integer", minimum: 1, maximum: 90, description: "How long it takes. 25 if left out." },
      at: str("When to start, with an offset, like 2026-12-28T14:00:00+00:00. Leave out to let them place it."), due: str("Deadline as YYYY-MM-DD.") } } } } }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: "leave_note", title: "Leave a note", description: "Leave one short note they see in their planner, such as \"The draft is ready to read\". Up to 500 characters.",
    inputSchema: { type: "object", required: ["note"], additionalProperties: false, properties: { note: str("The note, in plain words.") } }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
];

async function runTool(agent: AgentRow, name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (name === "when_busy") { const d = Number(args.days ?? 7); return busyTimes(agent.user_id, Number.isInteger(d) ? Math.min(14, Math.max(1, d)) : 7); }
  if (name === "read_plan") return planForAgent(agent);
  if (name === "suggest_tasks") {
    const { added, ids } = await addSteps(agent, args.tasks);
    return { count: ids.length, status: added ? "added" : "waiting", message: added ? "Added to their plan. They can undo it." : "Waiting in Bodi for their yes. Not in the plan yet." };
  }
  await leaveNote(agent, args.note);
  return { status: "left", message: "They'll see it in their planner." };
}

type Id = string | number | null;
interface Message { jsonrpc?: string; id?: Id; method?: string; params?: Record<string, unknown> & { _meta?: Record<string, unknown> } }
export interface Reply { status: number; body?: unknown }
const fail = (status: number, id: Id, code: number, message: string, data?: unknown): Reply => ({ status, body: { jsonrpc: "2.0", id, error: { code, message, ...(data !== undefined && { data }) } } });

/** Checks a message against its headers and answers it. `agent` is null only for messages that need no one signed in. */
export async function answerMcp(message: unknown, headers: Headers, agent: AgentRow): Promise<Reply> {
  const m = message as Message;
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(400, null, -32600, "One JSON-RPC message at a time, please.");
  if (m.id === undefined) return { status: 202 }; // a notification
  const id = typeof m.id === "string" || typeof m.id === "number" ? m.id : null;
  const params = m.params ?? {}, asked = params._meta?.[META + "protocolVersion"], header = headers.get("mcp-protocol-version");
  const modern = typeof asked === "string" || (!!header && !OLDER.includes(header) && m.method !== "initialize");
  if (modern) {
    const version = typeof asked === "string" ? asked : header!;
    if (version !== CURRENT) return fail(400, id, -32022, "That protocol version isn't supported.", { supported: [CURRENT, ...OLDER], requested: version });
    if (header !== version || headers.get("mcp-method") !== m.method || (m.method === "tools/call" && decodeName(headers.get("mcp-name")) !== params.name)) return fail(400, id, -32020, "The headers don't match the message.");
  }
  const ok = (result: Record<string, unknown>): Reply => ({ status: 200, body: { jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...result, _meta: { [META + "serverInfo"]: SERVER } } : result } });
  const keep = modern ? { ttlMs: 3600_000, cacheScope: "public" } : {};
  switch (m.method) {
    case "server/discover": return ok({ supportedVersions: [CURRENT, ...OLDER], capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...keep });
    case "initialize": {
      const v = String(params.protocolVersion ?? "");
      return ok({ protocolVersion: OLDER.includes(v) ? v : OLDER[0], capabilities: { tools: {} }, serverInfo: SERVER, instructions: INSTRUCTIONS });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS, ...keep });
    case "tools/call": {
      if (!TOOLS.some((t) => t.name === params.name)) return fail(modern ? 400 : 200, id, -32602, "There's no tool with that name.");
      const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments as Record<string, unknown> : {};
      try {
        const out = await runTool(agent, params.name as string, args);
        return ok({ content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out, isError: false });
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        return ok({ content: [{ type: "text", text: e.message }], isError: true });
      }
    }
    default: return fail(modern ? 404 : 200, id, -32601, "Bodi doesn't do that.");
  }
}
/** Names that aren't plain text travel as =?base64?…?= */
function decodeName(v: string | null) {
  const m = /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(v ?? "");
  return m ? Buffer.from(m[1], "base64").toString("utf8") : v;
}
