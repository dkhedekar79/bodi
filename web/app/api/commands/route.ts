import { db } from "@/lib/db";
import { json, readJson, route, options, rateLimit, HttpError } from "@/lib/http";
import { authenticate, activeExtension, feed, publicCommand } from "@/lib/core";
import { planForSession, planNote } from "@/lib/billing";
import { validateCommand } from "@/lib/planner";

export const OPTIONS = options;

export const GET = route(async (req) => {
  rateLimit(req, "cmdpoll", 600, 60_000);
  const a = await authenticate(req, "extension");
  const ext = a.connection!;
  rateLimit(req, `cmdpoll:${ext.id}`, 60, 60_000);
  const now = new Date().toISOString();
  const [commands] = await Promise.all([
    db().pendingCommands(a.session.id, now),
    (!ext.last_seen_at || Date.now() - Date.parse(ext.last_seen_at) >= 20_000)
      ? db().updateConnection(ext.id, { last_seen_at: now }) : null,
  ]);
  // Every ten minutes or so the extension also asks which plan its account is on.
  const plan = new URL(req.url).searchParams.get("plan") === "1" ? await planForSession(a.session.user_id) : null;
  return json({ ...(plan && { plan, planNote: planNote(plan) }), commands: commands.map(c => publicCommand(c.type === "setup_workspace" ? { ...c, payload: { ...c.payload, urls: [] } } : c)) });
});

export const POST = route(async (req) => {
  rateLimit(req, "cmdpost", 30, 60_000);
  const a = await authenticate(req, "web");
  const body = await readJson(req);
  let cmd;
  try { cmd = validateCommand(body.type, body.payload); } catch (e) { throw new HttpError(400, "invalid_command", String(e)); }
  if (!activeExtension(await db().listConnections(a.session.id))) throw new HttpError(409, "no_paired_extension", "Pair the extension first.");
  const c = await db().insertCommand({ session_id: a.session.id, type: cmd.type, payload: cmd.payload, source: "web", expires_at: new Date(Date.now() + 5 * 60_000).toISOString() });
  await feed(a.session.id, "command_queued", { id: c.id, type: c.type, source: "web" });
  return json({ id: c.id, status: c.status }, 201);
});
