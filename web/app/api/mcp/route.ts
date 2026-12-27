import { agentByAccess } from "@/lib/agents";
import { SCOPE, siteOrigin } from "@/lib/agent-oauth";
import { bearer } from "@/lib/auth";
import { HttpError, json, rateLimit } from "@/lib/http";
import { answerMcp } from "@/lib/mcp";

export const maxDuration = 30;

/** Where agents connect. See lib/mcp.ts for what they can do. */
export async function POST(req: Request) {
  const site = siteOrigin(req), from = req.headers.get("origin");
  if (from && from !== site) return json({ error: "forbidden_origin" }, 403);
  try {
    const token = bearer(req);
    if (!token) rateLimit(req, "mcp-stranger", 60, 60_000);
    const agent = token ? await agentByAccess(token) : null;
    if (!agent) return new Response(JSON.stringify({ error: token ? "invalid_token" : "unauthorized" }), { status: 401, headers: {
      "content-type": "application/json", "cache-control": "no-store",
      "www-authenticate": `Bearer resource_metadata="${site}/.well-known/oauth-protected-resource/api/mcp", scope="${SCOPE}"${token ? ', error="invalid_token"' : ""}` } });
    rateLimit(req, `mcp:${agent.id}`, 60, 60_000);
    const text = await req.text();
    let message: unknown;
    try { message = text.length > 64_000 ? undefined : JSON.parse(text); } catch { /* answered below */ }
    if (message === undefined) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "That isn't JSON Bodi can read." } }, 400);
    const { status, body } = await answerMcp(message, req.headers, agent);
    return body === undefined ? new Response(null, { status }) : new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof HttpError) return json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: e.message } }, e.status);
    console.error("mcp_error", (e as Error)?.message);
    return json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Something went wrong on Bodi's side." } }, 500);
  }
}
const none = () => new Response(null, { status: 405, headers: { allow: "POST" } });
export { none as GET, none as DELETE };
