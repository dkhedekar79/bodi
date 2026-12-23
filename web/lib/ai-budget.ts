import "server-only";
import { db } from "./db";

const DEFAULT_DAILY_CALLS = 3000;

/** The most AI calls this server makes in a day, for everyone together. Set BODI_AI_DAILY_CALLS to change it. */
export function dailyAiCap() {
  const set = Number(process.env.BODI_AI_DAILY_CALLS?.trim() || NaN);
  return Number.isInteger(set) && set >= 0 ? set : DEFAULT_DAILY_CALLS;
}

/** Call before every paid model request. Throws once today's cap is used up, so callers fall back to the rules. */
export async function spendAiCall() {
  if (!(await db().claimAiCall(dailyAiCap()))) throw new Error("daily AI cap reached");
}
