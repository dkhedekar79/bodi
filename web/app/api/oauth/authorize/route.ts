import { requireUser } from "@/lib/accounts";
import { approve, assertRoom } from "@/lib/agents";
import { backTo, readRequest, siteOrigin } from "@/lib/agent-oauth";
import { json, rateLimit, readJson, route } from "@/lib/http";
import { needsLatestSchema } from "@/lib/latest-schema";

/** For the page that asks "let this agent in?": who is asking, checked. */
export const GET = route(async (req) => {
  rateLimit(req, "oauth-ask", 60, 60_000);
  const user = await requireUser(req);
  return needsLatestSchema(async () => {
    const { name, host } = await readRequest(new URL(req.url).searchParams, siteOrigin(req));
    await assertRoom(user);
    return json({ name, host });
  });
});

/** The answer. The request is checked again: nothing the page says about it is taken on trust. */
export const POST = route(async (req) => {
  rateLimit(req, "oauth-answer", 20, 60_000);
  const user = await requireUser(req);
  const body = await readJson(req);
  const origin = siteOrigin(req);
  return needsLatestSchema(async () => {
    const { state, ...grant } = await readRequest(new URLSearchParams(typeof body.query === "string" ? body.query : ""), origin);
    if (body.allow !== true) return json({ to: backTo(grant.redirectUri, origin, { error: "access_denied", state }) });
    return json({ to: backTo(grant.redirectUri, origin, { code: await approve(user, grant), state }) });
  });
});
