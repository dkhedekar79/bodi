import { newToken, sha256, normalizePairingCode, pairingHash } from "@/lib/auth";
import { db } from "@/lib/db";
import { json, readJson, route, options, rateLimit, HttpError } from "@/lib/http";
import { publicSession, feed } from "@/lib/core";

export const OPTIONS = options;

export const POST = route(async (req) => {
  const body = await readJson(req);
  // `wait`: the extension made the code itself and asks every few seconds until someone pastes it on the site.
  const wait = body.wait === true;
  rateLimit(req, wait ? "pairwait" : "pair", wait ? 600 : 10, 10 * 60_000);
  const code = normalizePairingCode(body.pairingCode);
  if (!code) throw new HttpError(400, "invalid_pairing_code");
  const now = new Date().toISOString();
  const s = await db().consumePairing(pairingHash(code), now);
  if (!s && wait) return json({ waiting: true });
  if (!s) throw new HttpError(401, "pairing_code_invalid_or_expired");
  await db().revokeExtensions(s.id, now); // one active extension per session
  const token = newToken("be");
  await db().insertConnection({ session_id: s.id, device: "extension", token_hash: sha256(token), last_seen_at: now });
  await feed(s.id, "extension_paired", {});
  return json({ sessionId: s.id, token, session: publicSession(s) });
});
