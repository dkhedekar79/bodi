import { requireUser } from "@/lib/accounts";
import { planFor } from "@/lib/billing";
import { db, schemaBehind, type Match, type Table } from "@/lib/db";
import { rateLimit, route } from "@/lib/http";
import { HISTORY_TYPES } from "@/lib/history";

export const maxDuration = 30;
const EVENTS = [...HISTORY_TYPES, "activity", "user_refocused", "agent_reply", "command_executed", "command_queued", "command_acked", "extension_paired", "extension_disconnected"];
/** Columns that open something or belong to the machinery. They'd be no use to the person and a risk in a downloads folder. */
const SECRET = /hash|token|^user_id$|^customer$|^reference$|_expires$/;
const clean = (row: object) => Object.fromEntries(Object.entries(row).filter(([k]) => !SECRET.test(k)));

/** Everything Bodi's own database holds about someone, as one file. */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `export:${user.id}`, 6, 60 * 60_000);
  const rows = async (table: Table, match: Match = { user_id: user.id }) => {
    try { return (await db().find<object>(table, match)).map(clean); } catch (e) { if (schemaBehind(e)) return []; throw e; }
  };
  const ids = await db().sessionIdsForUser(user.id);
  const since = new Date(Date.parse(user.created_at) - 86400_000).toISOString();
  const [plan, events, groups, drive, services, tasks, reports, feedback, agents, fromAgents, busy, payment] = await Promise.all([
    planFor(user), Promise.all(EVENTS.map((t) => db().eventsForSessions(ids, [t], since, 1000))), db().listChallenges(user.id),
    db().googleDriveConnection(user.id).catch(() => null), db().connectorConnections(user.id).catch(() => []),
    rows("bodi_tasks"), rows("group_reports", { reporter_id: user.id }), rows("bodi_feedback"), rows("bodi_agents"), rows("bodi_agent_items"), rows("bodi_busy", { id: user.id }), rows("bodi_plans", { id: user.id }),
  ]);
  const file = {
    about: "Everything Bodi's website keeps about you. Calendars, blocking lists and Bodi's notes live in your Chrome extension; your email and log-ins are with Clerk; card details are with Stripe.",
    madeAt: new Date().toISOString(),
    you: { name: user.name, voice: user.personality ?? null, joined: user.created_at, termsVersion: user.terms_version, termsAcceptedAt: user.terms_accepted_at },
    plan, payment,
    history: events.flat().sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)).map((e) => ({ at: e.occurred_at, type: e.type, ...e.data })),
    tasks,
    groups: groups.map((g) => g.name),
    reports, feedback, agents, fromAgents, busy: busy[0] ?? null,
    connections: [...(drive ? ["google-drive"] : []), ...services.map((s) => s.provider)],
  };
  return new Response(JSON.stringify(file, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="bodi-${new Date().toISOString().slice(0, 10)}.json"` } });
});
