import "server-only";
import { getElevenLabsConfig } from "./elevenlabs";

// What Bodi's agent has used on ElevenLabs, read from ElevenLabs itself, so nothing is stored here.
// Every request Bodi makes is one short conversation. The list gives the credits and price of each one;
// token counts are only in each conversation's details, so the newest are read exactly and the rest are
// worked out from their price.
const API = "https://api.elevenlabs.io/v1";
const DAY = 86_400;
const PAGES = 10, PAGE_SIZE = 100, READ_TOKENS_FOR = 30, AT_ONCE = 6;
const TIMEOUT_MS = 12_000, KEEP_MS = 60_000;

export interface UsageSpan { requests: number; credits: number; usd: number; tokensIn: number; tokensOut: number }
export type Usage =
  | { available: true; today: UsageSpan; week: UsageSpan; month: UsageSpan; tokensExact: boolean; partial: boolean; plan: { used: number; limit: number; resetsAt: string | null } | null; asOf: string }
  | { available: false; reason: "not_configured" | "key_cannot_read" | "unreachable" };

interface Summary { conversation_id: string; start_time_unix_secs: number; cost?: number | null; cost_fiat?: number | null }
interface Tokens { in: number; out: number }
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

class Refused extends Error {}
async function read(path: string, apiKey: string, signal: AbortSignal) {
  const res = await fetch(`${API}${path}`, { headers: { "xi-api-key": apiKey }, cache: "no-store", redirect: "error", signal });
  if (res.status === 401 || res.status === 403) throw new Refused();
  if (!res.ok) throw new Error(`usage HTTP ${res.status}`);
  return res.json();
}

/** Sum every model's tokens in one conversation's bill. */
export function conversationTokens(detail: unknown): Tokens | null {
  type Count = { tokens?: number };
  type Model = { input?: Count; input_cache_read?: Count; input_cache_write?: Count; output_total?: Count };
  const billing = (detail as { metadata?: { charging?: { llm_usage?: { irreversible_generation?: { model_usage?: Record<string, Model> } } } } })?.metadata?.charging?.llm_usage;
  const models = billing?.irreversible_generation?.model_usage;
  if (!models) return null;
  const total = { in: 0, out: 0 };
  for (const m of Object.values(models)) {
    total.in += num(m.input?.tokens) + num(m.input_cache_read?.tokens) + num(m.input_cache_write?.tokens);
    total.out += num(m.output_total?.tokens);
  }
  return total;
}

const tokenCache = new Map<string, Tokens>();
async function tokensFor(ids: string[], apiKey: string, signal: AbortSignal) {
  const queue = ids.filter((id) => /^[\w-]{1,128}$/.test(id) && !tokenCache.has(id));
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const t = conversationTokens(await read(`/convai/conversations/${id}`, apiKey, signal).catch(() => null));
      if (t) tokenCache.set(id, t);
    }
  }));
  while (tokenCache.size > 2000) tokenCache.delete(tokenCache.keys().next().value!);
}

export function summariseUsage(list: Summary[], tokens: Map<string, Tokens>, now: number, dayStart: number) {
  // Average tokens per dollar over the requests read exactly, for the ones that weren't.
  const known = list.filter((c) => tokens.has(c.conversation_id));
  const knownUsd = known.reduce((n, c) => n + num(c.cost_fiat), 0);
  const rate = (side: keyof Tokens) => (knownUsd ? known.reduce((n, c) => n + tokens.get(c.conversation_id)![side], 0) / knownUsd : 0);
  const perUsd = { in: rate("in"), out: rate("out") };
  const span = (from: number): UsageSpan => {
    const s = { requests: 0, credits: 0, usd: 0, tokensIn: 0, tokensOut: 0 };
    for (const c of list) {
      if (c.start_time_unix_secs < from) continue;
      const t = tokens.get(c.conversation_id), usd = num(c.cost_fiat);
      s.requests++; s.credits += num(c.cost); s.usd += usd;
      s.tokensIn += t ? t.in : usd * perUsd.in;
      s.tokensOut += t ? t.out : usd * perUsd.out;
    }
    return { ...s, tokensIn: Math.round(s.tokensIn), tokensOut: Math.round(s.tokensOut) };
  };
  return { today: span(dayStart), week: span(now - 7 * DAY), month: span(now - 30 * DAY), tokensExact: known.length === list.length };
}

let kept: { at: number; key: string; usage: Usage } | null = null;

/** dayStart is midnight where the person is, in unix seconds. */
export async function elevenLabsUsage(dayStart: number): Promise<Usage> {
  const config = getElevenLabsConfig();
  if (!config) return { available: false, reason: "not_configured" };
  const key = `${config.agentId}:${dayStart}`;
  if (kept && kept.key === key && Date.now() - kept.at < KEEP_MS) return kept.usage;
  const now = Math.floor(Date.now() / 1000);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const list: Summary[] = [];
    let cursor: string | null = null, partial = false;
    for (let page = 0; page < PAGES; page++) {
      const q = new URLSearchParams({ agent_id: config.agentId, page_size: String(PAGE_SIZE), call_start_after_unix: String(now - 30 * DAY), ...(cursor && { cursor }) });
      const r = await read(`/convai/conversations?${q}`, config.apiKey, signal) as { conversations?: Summary[]; has_more?: boolean; next_cursor?: string | null };
      list.push(...(r.conversations ?? []));
      cursor = r.has_more ? r.next_cursor ?? null : null;
      if (!cursor) break;
      partial = page === PAGES - 1;
    }
    const newest = [...list].sort((a, b) => b.start_time_unix_secs - a.start_time_unix_secs).slice(0, READ_TOKENS_FOR).map((c) => c.conversation_id);
    const [, account] = await Promise.all([
      tokensFor(newest, config.apiKey, signal),
      // The plan's credits are a bonus: many keys may not read the account.
      read("/user/subscription", config.apiKey, signal).catch(() => null) as Promise<{ character_count?: number; character_limit?: number; next_character_count_reset_unix?: number } | null>,
    ]);
    const plan = account && num(account.character_limit)
      ? { used: num(account.character_count), limit: num(account.character_limit), resetsAt: num(account.next_character_count_reset_unix) ? new Date(account.next_character_count_reset_unix! * 1000).toISOString() : null }
      : null;
    const usage: Usage = { available: true, ...summariseUsage(list, tokenCache, now, dayStart), partial, plan, asOf: new Date().toISOString() };
    kept = { at: Date.now(), key, usage };
    return usage;
  } catch (e) {
    if (!(e instanceof Refused)) console.error("usage_error", (e as Error)?.message);
    return { available: false, reason: e instanceof Refused ? "key_cannot_read" : "unreachable" };
  }
}
