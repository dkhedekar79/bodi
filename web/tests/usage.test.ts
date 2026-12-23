import { afterEach, describe, expect, it, vi } from "vitest";
import { conversationTokens, elevenLabsUsage, summariseUsage } from "../lib/usage";

const detail = (input: number, output: number) => ({ metadata: { charging: { llm_usage: { irreversible_generation: { model_usage: { "gpt-4.1-mini": { input: { tokens: input }, input_cache_read: { tokens: 100 }, output_total: { tokens: output } } } } } } } });
const now = 1_798_062_000;

describe("ElevenLabs usage", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

  it("adds up a conversation's tokens, cached input included", () => {
    expect(conversationTokens(detail(8305, 232))).toEqual({ in: 8405, out: 232 });
    expect(conversationTokens({ metadata: {} })).toBeNull();
  });

  it("splits by day, week and month, and works out unread tokens from the price", () => {
    const list = [
      { conversation_id: "a", start_time_unix_secs: now - 60, cost: 50, cost_fiat: 0.006 },
      { conversation_id: "b", start_time_unix_secs: now - 3 * 86_400, cost: 25, cost_fiat: 0.003 },
      { conversation_id: "c", start_time_unix_secs: now - 20 * 86_400, cost: null, cost_fiat: null },
    ];
    const r = summariseUsage(list, new Map([["a", { in: 8000, out: 200 }]]), now, now - 3600);
    expect(r.today).toEqual({ requests: 1, credits: 50, usd: 0.006, tokensIn: 8000, tokensOut: 200 });
    expect(r.week).toMatchObject({ requests: 2, credits: 75, tokensIn: 12000, tokensOut: 300 });
    expect(r.month.requests).toBe(3);
    expect(r.tokensExact).toBe(false);
  });

  it("reads every page and survives a key that can't see the plan", async () => {
    vi.useFakeTimers({ now: now * 1000, toFake: ["Date"] });
    vi.stubEnv("ELEVENLABS_API_KEY", "k"); vi.stubEnv("ELEVENLABS_AGENT_ID", "agent_12345678");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = new URL(url), id = u.pathname.split("/conversations/")[1];
      if (u.pathname.endsWith("/subscription")) return Response.json({}, { status: 401 });
      if (id) return Response.json(detail(1000, 10));
      const second = u.searchParams.get("cursor") === "next";
      return Response.json({ conversations: [{ conversation_id: second ? "p2" : "p1", start_time_unix_secs: now - 10, cost: 25, cost_fiat: 0.003 }], has_more: !second, next_cursor: second ? null : "next" });
    }));
    expect(await elevenLabsUsage(now - 3600)).toMatchObject({ available: true, today: { requests: 2, tokensIn: 2200, tokensOut: 20, credits: 50 }, tokensExact: true, partial: false, plan: null });
  });

  it("says so when the key may not read conversations", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "k"); vi.stubEnv("ELEVENLABS_AGENT_ID", "agent_87654321");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({}, { status: 401 })));
    expect(await elevenLabsUsage(now)).toEqual({ available: false, reason: "key_cannot_read" });
  });
});
