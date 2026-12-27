"use client";
// Settings, Plan: what you're on, what Pro adds, and buying, cancelling or fixing a payment. Paying happens on Stripe's page.
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { currencyFor, OFFERS, price, type Currency, type Offer, type Plan } from "@/lib/plan";
import { askExtension } from "../app-client";
import { Check } from "../icons";
import { api, ApiError } from "../lib-client";
import { Button, Segmented } from "../ui";

interface Billing { plan: Plan; selling: boolean; launched: boolean; left: { founding: number; lifetime: number } | null }
const FREE_HAS = ["Unlimited focus blocks and blocking", "A nudge when you drift", "One set-up and ten chats a day", "Your last 7 days", "One agent"];
const PRO_HAS = ["Bodi closes and locks distractions", "Blocks that start by themselves", "He remembers how you work and sets up your way", "Your whole history and 12 weeks of focus", "As many set-ups, chats and agents as you need"];
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" }) : "");
const post = <T,>(body: Record<string, unknown>) => api<T>("/api/billing", { method: "POST", body });
const said = (e: unknown) => (e instanceof ApiError && e.status !== 500 && e.message !== e.code ? e.message : "That didn’t go through, and nothing changed. Let’s try again.");

function title({ plan, trialEndsAt }: Plan) {
  if (plan === "trial") { const d = Math.max(1, Math.ceil((Date.parse(trialEndsAt!) - Date.now()) / 86400_000)); return `${d} ${d === 1 ? "day" : "days"} of Pro left to try`; }
  return { free: "You’re on Free", pro: "You’re on Pro", founding: "You’re a founding member", lifetime: "You’ve got Bodi for life", pilot: "You’ve got all of Pro" }[plan];
}
function about(p: Plan) {
  if (p.plan === "pilot") return "It’s free while Bodi’s being tested. When he launches you get another 7 days of it, then you choose. You’ll never be charged without picking a plan.";
  if (p.plan === "trial") return "After that you’re on Free, which is yours for good. Nothing gets charged.";
  if (p.plan === "free") return "Useful every day, for good. Pro is where Bodi gets to know you.";
  if (p.plan === "lifetime") return "Paid once, every future update included. Thank you.";
  if (p.late) return "Your last payment didn’t go through. Stripe will try again, or you can change the card now.";
  return p.ending ? `Cancelled. You keep Pro until ${day(p.renewsAt)}, then you’re on Free.` : `Renews on ${day(p.renewsAt)}. Cancel any time and keep what you’ve paid for.`;
}

export function PlanPanel({ reload }: { reload: () => Promise<void> }) {
  const [b, setB] = useState<Billing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [term, setTerm] = useState<"monthly" | "yearly" | "lifetime">("monthly");
  const [currency, setCurrency] = useState<Currency>("gbp");
  const load = useCallback(async () => { try { setB(await api<Billing>("/api/billing")); } catch { setError("Your plan didn’t load. Let’s try again."); } }, []);
  useEffect(() => {
    const url = new URL(location.href), session = url.searchParams.get("paid");
    // Reading the browser's time zone is only possible here, after the page is drawn.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrency(currencyFor(Intl.DateTimeFormat().resolvedOptions().timeZone));
    if (!session) return void load();
    url.searchParams.delete("paid");
    history.replaceState(history.state, "", url);
    void post({ action: "paid", session }).then(async () => { await Promise.all([load(), reload()]); void askExtension("poll", { plan: true }); setNotice("That’s gone through. Thank you."); }, async () => { await load(); setNotice("Your payment is being confirmed. Give it a minute, then reload this page."); });
  }, [load, reload]);

  const go = async (name: string, body: Record<string, unknown>) => {
    setBusy(name); setError(null); setNotice("");
    try {
      const r = await post<{ url?: string; plan?: Plan }>(body);
      if (r.url) return location.assign(r.url);
      await Promise.all([load(), reload()]);
    } catch (e) { setError(said(e)); }
    setBusy(null);
  };
  if (!b) return error ? <div><p className="form-error" role="alert">{error}</p><Button onClick={() => { setError(null); void load(); }}>Try again</Button></div> : <p className="start-hint" role="status">Looking up your plan…</p>;

  const { plan, selling, left } = b;
  const paying = plan.billing === "month" || plan.billing === "year", canBuy = selling && !plan.billing;
  const founding = !!left?.founding, offer: Offer = term === "monthly" && founding ? "founding" : term;
  const per = { month: "a month", year: "a year", once: "once" }[OFFERS[offer].billing];
  const small = offer === "founding" ? `Founding price, half of ${price("monthly", currency)}, for as long as you stay. ${left!.founding} left.`
    : offer === "yearly" ? "Two months cheaper than paying monthly." : offer === "lifetime" ? `Every future update included. ${left?.lifetime ?? 0} left.` : "Cancel any time.";
  const terms = [{ id: "monthly" as const, label: "Monthly" }, { id: "yearly" as const, label: "Yearly" }, ...(left?.lifetime ? [{ id: "lifetime" as const, label: "Once" }] : [])];
  return <>
    <div className="plan-now"><Image src={plan.pro ? "/bodi/mood/mood-celebrate.webp" : "/bodi/mood/mood-encourage.webp"} width={112} height={112} alt="" />
      <div><h2>{title(plan)}</h2><p className="start-hint">{about(plan)}</p></div></div>
    {notice && <p className="plan-notice" role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {canBuy && <div className="plan-buy">
      <Segmented label="How to pay" options={terms} value={term} onChange={setTerm} />
      <p className="plan-price"><b>{price(offer, currency)}</b> {per}</p>
      <p className="start-hint">{small}</p>
      <Button variant="primary" size="lg" busy={busy === "buy"} disabled={!!busy} onClick={() => void go("buy", { action: "buy", offer, currency })}>{offer === "lifetime" ? "Get Bodi for life" : "Get Pro"}</Button>
      <p className="plan-small">Tax included. You pay on Stripe’s page, so Bodi never sees your card. By paying you agree to the <Link className="link" href="/terms#paid" target="_blank">Terms</Link>.</p>
    </div>}
    {(paying || plan.plan === "lifetime") && <div className="setting-actions">
      {plan.late ? <Button variant="primary" busy={busy === "manage"} disabled={!!busy} onClick={() => void go("manage", { action: "manage" })}>Change card</Button> : <Button busy={busy === "manage"} disabled={!!busy} onClick={() => void go("manage", { action: "manage" })}>{paying ? "Card and receipts" : "Receipts"}</Button>}
      {paying && (plan.ending ? <Button variant="primary" busy={busy === "keep"} disabled={!!busy} onClick={() => void go("keep", { action: "keep" })}>Keep Pro</Button>
        : <Button variant="ghost" busy={busy === "cancel"} disabled={!!busy} onClick={() => void go("cancel", { action: "cancel" })}>Cancel Pro</Button>)}
    </div>}
    <div className="sheet-cols plan-compare settings-group">
      {([["Free", FREE_HAS], ["Pro", PRO_HAS]] as const).map(([name, has]) => <section key={name} aria-labelledby={`has-${name}`}><h3 id={`has-${name}`}>{name}{name === "Pro" && <small> has all that, and</small>}</h3>
        <ul>{has.map((x) => <li key={x}><Check size={17} strokeWidth={2} aria-hidden="true" />{x}</li>)}</ul></section>)}
    </div>
  </>;
}

/** Shown in place of something only Pro has. */
export function ProNote({ children }: { children: string }) {
  return <p className="pro-note">{children} <a className="link" href="/account#plan">See Pro</a></p>;
}
