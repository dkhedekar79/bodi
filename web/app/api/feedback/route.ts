import { requireUser } from "@/lib/accounts";
import { db } from "@/lib/db";
import { HttpError, json, rateLimit, readJson, route } from "@/lib/http";
import { needsLatestSchema } from "@/lib/latest-schema";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max) : "");

// "Tell Bodi what went wrong". The last actions come only when the person ticked the box that shows them.
export const POST = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `feedback:${user.id}`, 10, 60 * 60_000);
  const body = await readJson(req);
  const message = text(body.message, 2000);
  if (!message) throw new HttpError(400, "message_required", "Tell Bodi what happened first.");
  const actions = Array.isArray(body.actions) ? body.actions.slice(0, 20).map((a) => text(a, 200)).filter(Boolean) : [];
  await needsLatestSchema(() => db().add("bodi_feedback", { user_id: user.id, message, actions: actions.length ? actions : null }));
  return json({ ok: true }, 201);
});
