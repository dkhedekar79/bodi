"use client";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../lib-client";

interface Span { requests: number; credits: number; usd: number; tokensIn: number; tokensOut: number }
type Usage =
  | { available: true; today: Span; week: Span; month: Span; tokensExact: boolean; partial: boolean; plan: { used: number; limit: number; resetsAt: string | null } | null }
  | { available: false; reason: string };

const WHY: Record<string, string> = {
  not_configured: "ElevenLabs isn’t set up on this site, so there’s nothing to show.",
  key_cannot_read: "The site’s ElevenLabs key isn’t allowed to read usage. In ElevenLabs, edit the key and give ElevenAgents “Read” access as well as “Write”.",
  unreachable: "Couldn’t reach ElevenLabs just now.",
};
const whole = (n: number) => Math.round(n).toLocaleString();
const money = (n: number) => (n === 0 ? "$0.00" : n < 0.01 ? "under $0.01" : `$${n.toFixed(2)}`);

/** Settings → what the AI has used on ElevenLabs, and about what that costs. */
export default function AiUsagePanel() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [hidden, setHidden] = useState(false);
  const load = useCallback(async () => {
    const midnight = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
    try { setUsage(await api<Usage>(`/api/usage?dayStart=${midnight}`)); }
    catch (e) { if (e instanceof ApiError && e.code === "usage_off") setHidden(true); else setUsage({ available: false, reason: "unreachable" }); }
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  if (hidden) return null;

  return (
    <section className="panel" id="usage" aria-labelledby="usage-title">
      <div className="panel-head"><h2 id="usage-title">AI usage</h2><p>ElevenLabs, everyone on this site</p></div>
      {!usage ? <p className="start-hint" role="status">Asking ElevenLabs…</p> : !usage.available ? (
        <>
          <p className="start-hint" role="status">{WHY[usage.reason] ?? WHY.unreachable}</p>
          <div style={{ marginTop: 14 }}><button className="btn-quiet" onClick={() => { setUsage(null); void load(); }}>Try again</button></div>
        </>
      ) : (
        <>
          <div className="usage-scroll">
            <table className="usage-table">
              <thead><tr><th scope="col" aria-label="Period" /><th scope="col">Requests</th><th scope="col">Tokens in</th><th scope="col">Tokens out</th><th scope="col">Credits</th><th scope="col">Est. cost</th></tr></thead>
              <tbody>
                {([["Today", usage.today], ["Last 7 days", usage.week], ["Last 30 days", usage.month]] as const).map(([label, s]) => (
                  <tr key={label}><th scope="row">{label}</th><td>{whole(s.requests)}</td><td>{whole(s.tokensIn)}</td><td>{whole(s.tokensOut)}</td><td>{whole(s.credits)}</td><td><strong>{money(s.usd)}</strong></td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {usage.plan && <p className="start-hint">{whole(usage.plan.used)} of {whole(usage.plan.limit)} credits used on the ElevenLabs plan{usage.plan.resetsAt ? `, which resets ${new Date(usage.plan.resetsAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}` : ""}.</p>}
          <p className="start-hint">Cost is what ElevenLabs lists for these credits. If your plan already includes them, you don’t pay it on top.
            {!usage.tokensExact && " Token counts are exact for the newest requests and estimated from the price for older ones."}
            {usage.partial && " Only the newest 1,000 requests are counted."}</p>
        </>
      )}
    </section>
  );
}
