import { connection } from "next/server";
import { json, route, options } from "@/lib/http";
import { clerkOn } from "@/lib/clerk";
import { db } from "@/lib/db";
import { getNebiusConfig } from "@/lib/nebius";
import { configuredWebPlanner } from "@/lib/web-planner";
import { interactiveProviders } from "@/lib/interactive-providers";

export const OPTIONS = options;

/** What to fix, in words that give nothing away. The full message goes to the server log. */
function dbProblem({ code = "", message = "" }: { code?: string; message?: string }) {
  if (/^(PGRST205|42P01)$/.test(code)) return "tables missing: run the schema file in this project's SQL editor";
  if (code === "42501") return "the key may not read the tables: use the secret (service_role) key";
  if (/api key|jwt|jws/i.test(message) || /^PGRST30/.test(code)) return "the key was refused: use this project's secret key";
  if (/fetch failed|ENOTFOUND|invalid path|not found/i.test(message)) return "no database at that address: check the project URL";
  return `unknown (${code || "no code"})`;
}

export const GET = route(async () => {
  await connection();
  const planner = configuredWebPlanner();
  let databaseProblem: string | null = null;
  const hits = await db().lastAiHealth().catch((e: Error & { code?: string }) => {
    console.error("status_db_error", e.code, e.message);
    databaseProblem = dbProblem(e);
    return null;
  });
  // Log-in needs both Clerk keys and the users.clerk_user_id column.
  const accounts = !clerkOn() ? "off" : await db().userByClerkId("status-check").then(() => "ready", () => "needs the latest schema file");
  return json({
    accounts,
    database: db().kind,
    aiPlanner: planner,
    webPlanner: planner,
    chromeAgent: interactiveProviders()[0]?.name ?? (getNebiusConfig() ? "nebius" : "rules"),
    nebiusModel: getNebiusConfig()?.model ?? null,
    // null = database schema is out of date: re-run web/supabase/schema.sql (or web/postgres/schema.sql).
    schemaUpToDate: hits !== null,
    databaseProblem,
    // Last AI call per flow: "elevenlabs:ok", or the provider and why it failed (then the rules answered).
    lastAi: hits ? Object.fromEntries(hits.map(h => [h.flow, { at: h.received_at, result: h.result }])) : null,
    // Presence only, never values.
    config: {
      elevenLabsApiKey: !!process.env.ELEVENLABS_API_KEY,
      elevenLabsAgentId: !!process.env.ELEVENLABS_AGENT_ID,
    },
  });
});
