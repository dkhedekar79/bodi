import "server-only";
// The last AI call per flow (only the agent today), shown on /api/status so a silent fallback is visible.
// Stored in ai_health; result is provider + ok/error reason, never content.
import { after } from "next/server";
import { db } from "./db";

/** Bookkeeping only: the write runs after the response, so a reply never waits on it. */
export async function recordAi(flow: "agent", provider: string, outcome: string) {
  const result = `${provider}:${outcome}`.replace(/\s+/g, " ").slice(0, 80);
  if (outcome !== "ok") console.warn("ai_call_failed", { flow, result });
  const write = () => db().recordAiHealth(flow, result).catch(() => undefined);
  try { after(write); } catch { void write(); } // no request scope (tests, scripts): fire and forget
}

export const errorReason = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 70);
