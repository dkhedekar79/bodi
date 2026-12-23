// The daily AI cap, and "Open from Drive/Classroom…" requests that never reach the AI.
import { afterEach, describe, expect, it, vi } from "vitest";
import { interactiveProviders, interactiveReply } from "@/lib/interactive-providers";
import { agentTurn, type AgentContext } from "@/lib/agent";
import { connectorTurn } from "@/lib/connector-request";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("daily AI cap", () => {
  it("makes no model request once the cap is reached", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    vi.stubEnv("BODI_AI_DAILY_CALLS", "0");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(interactiveReply(interactiveProviders()[0], "x", {}, "agent")).rejects.toThrow("daily AI cap");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("daily AI cap on the fallback provider", () => {
  it("falls back to the rules without a request", async () => {
    vi.stubEnv("BODI_AI_DAILY_CALLS", "0");
    const fetchImpl = vi.fn();
    const turn = await agentTurn("mute all tabs", [], {} as AgentContext, { nebiusOnly: true, env: { NEBIUS_API_KEY: "k", NEBIUS_MODEL_ID: "m" }, fetchImpl });
    expect(turn.engine).toBe("rules");
    expect(turn.fallbackDetail).toContain("daily AI cap");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("connector requests in the chat", () => {
  it("leaves ordinary requests to the agent", async () => {
    expect(await connectorTurn("open my biology notes", [], "u1")).toBeNull();
  });
  it("answers when the service isn't connected", async () => {
    expect(await connectorTurn("Open from Drive: Biology Notes", [], null)).toMatchObject({ done: true, reply: expect.stringContaining("Google Drive") });
    expect(await connectorTurn("Open from Meet: next", [], null)).toMatchObject({ done: true, reply: expect.stringContaining("Google Meet") });
  });
  it("reports what Chrome did on the next turn", async () => {
    const step = (ok: boolean) => ({ id: "action_0", name: "open_url", args: { url: "https://docs.google.com/document/d/1/edit" }, result: { ok } });
    expect(await connectorTurn("Open from Drive: Biology Notes", [step(true)], "u1")).toEqual({ done: true, reply: "Opened it from Google Drive." });
    expect(await connectorTurn("Open from Drive: Biology Notes", [step(false)], "u1")).toMatchObject({ done: true, reply: expect.stringContaining("couldn’t") });
  });
});
