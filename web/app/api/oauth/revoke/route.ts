import { revokeToken } from "@/lib/agents";
import { json, rateLimit, route } from "@/lib/http";
import { needsLatestSchema } from "@/lib/latest-schema";

export const POST = route(async (req) => {
  rateLimit(req, "oauth-revoke", 60, 60_000);
  const token = new URLSearchParams((await req.text()).slice(0, 4096)).get("token");
  if (token) await needsLatestSchema(() => revokeToken(token));
  return json({});
});
