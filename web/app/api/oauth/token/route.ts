import { mcpAddress, pkceMatches, siteOrigin } from "@/lib/agent-oauth";
import { redeemCode, refreshKeys } from "@/lib/agents";
import { HttpError, json, rateLimit, route } from "@/lib/http";
import { needsLatestSchema } from "@/lib/latest-schema";

export const POST = route(async (req) => {
  rateLimit(req, "oauth-token", 120, 60_000);
  const text = await req.text();
  if (text.length > 8192) throw new HttpError(413, "payload_too_large");
  const form = new URLSearchParams(text), f = (k: string) => form.get(k) ?? "", origin = siteOrigin(req);
  const resource = f("resource").replace(/\/$/, "");
  if (resource && resource !== mcpAddress(origin) && resource !== origin) throw new HttpError(400, "invalid_target");
  const kind = f("grant_type");
  if (kind !== "authorization_code" && kind !== "refresh_token") throw new HttpError(400, "unsupported_grant_type");
  const keys = await needsLatestSchema(() => kind === "refresh_token" ? refreshKeys(f("refresh_token"), f("client_id")) : redeemCode(f("code"), f("client_id"), f("redirect_uri"), pkceMatches(f("code_verifier"))));
  if (!keys) throw new HttpError(400, "invalid_grant");
  return json(keys);
});
