import { registerClient } from "@/lib/agent-oauth";
import { json, rateLimit, readJson, route } from "@/lib/http";
import { needsLatestSchema } from "@/lib/latest-schema";

export const POST = route(async (req) => {
  rateLimit(req, "oauth-register", 20, 60 * 60_000);
  const body = await readJson(req);
  return json(await needsLatestSchema(() => registerClient(body)), 201);
});
