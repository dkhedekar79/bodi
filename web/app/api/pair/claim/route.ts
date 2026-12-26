import { normalizePairingCode, pairingHash } from "@/lib/auth";
import { db } from "@/lib/db";
import { HttpError, json, options, rateLimit, readJson, route } from "@/lib/http";
import { authenticate } from "@/lib/core";

export const OPTIONS = options;

// The other way round from /api/pair/code: the extension made the code, and the person pastes it here. That lets
// the browser holding the same code collect a token for this workspace from /api/pair, for the next five minutes.
export const POST = route(async (req) => {
  rateLimit(req, "pairclaim", 30, 10 * 60_000);
  const a = await authenticate(req, "web");
  const code = normalizePairingCode((await readJson(req)).pairingCode);
  if (!code) throw new HttpError(400, "invalid_pairing_code");
  await db().rotatePairing(a.session.id, pairingHash(code), new Date(Date.now() + 5 * 60_000).toISOString());
  return json({ ok: true });
});
