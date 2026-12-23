import { connection } from "next/server";
import { json, route, options } from "@/lib/http";
import { db } from "@/lib/db";
import { getNebiusConfig } from "@/lib/nebius";
import { configuredWebPlanner } from "@/lib/web-planner";
import { interactiveProviders } from "@/lib/interactive-providers";

export const OPTIONS = options;

export const GET = route(async () => {
  await connection();
  const planner = configuredWebPlanner();
  const hits = await db().lastAiHealth().catch(() => null);
  return json({
    database: db().kind,
    aiPlanner: planner,
    webPlanner: planner,
    chromeAgent: interactiveProviders()[0]?.name ?? (getNebiusConfig() ? "nebius" : "rules"),
    nebiusModel: getNebiusConfig()?.model ?? null,
    // null = database schema is out of date: re-run web/supabase/schema.sql (or web/postgres/schema.sql).
    schemaUpToDate: hits !== null,
    // Last AI call per flow: "elevenlabs:ok", or the provider and why it failed (then the rules answered).
    lastAi: hits ? Object.fromEntries(hits.map(h => [h.flow, { at: h.received_at, result: h.result }])) : null,
    // Presence only, never values.
    config: {
      elevenLabsApiKey: !!process.env.ELEVENLABS_API_KEY,
      elevenLabsAgentId: !!process.env.ELEVENLABS_AGENT_ID,
    },
  });
});
