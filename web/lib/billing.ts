import "server-only";
// Bodi Pro on Stripe. Nothing is for sale until STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are set, and nobody is limited
// until the date in BODI_LAUNCH. Stripe is asked for the truth every time: a webhook only says "look at this one again".
import { createHmac } from "crypto";
import { safeEqual } from "./auth";
import { db, schemaBehind, type UserRow } from "./db";
import { HttpError } from "./http";
import { needsLatestSchema } from "./latest-schema";
import { OFFERS, TRIAL_DAYS, type Currency, type Offer, type Plan } from "./plan";

const API = "https://api.stripe.com/v1";
/** The first version with Managed Payments. */
const API_VERSION = "2025-03-31.basil";
/** Software sold as a subscription, for personal use. */
const TAX_CODE = "txcd_10103000";
const DAY = 86400_000;

export interface PlanRow {
  id: string; plan: "pro" | "founding" | "lifetime"; status: "active" | "past_due" | "ended"; billing: "month" | "year" | "once";
  customer: string | null; reference: string; renews_at: string | null; ending: boolean; updated_at: string;
}

const env = (name: string) => process.env[name]?.trim() || "";
export const paymentsOn = () => !!env("STRIPE_SECRET_KEY") && !!env("STRIPE_WEBHOOK_SECRET");
/** When Free starts to mean Free. Until then everyone has all of Pro. */
export function launchTime(): number | null {
  const ms = Date.parse(env("BODI_LAUNCH"));
  return Number.isFinite(ms) ? ms : null;
}

// ---------- who has what ----------
async function planRow(userId: string): Promise<PlanRow | null> {
  try { return (await db().find<PlanRow>("bodi_plans", { id: userId }))[0] ?? null; }
  catch (e) { if (schemaBehind(e)) return null; throw e; }
}
export function planFrom(row: PlanRow | null, createdAt: string, now = Date.now()): Plan {
  if (row && row.status !== "ended") return {
    plan: row.plan, pro: true, billing: row.billing,
    ...(row.renews_at && { renewsAt: new Date(row.renews_at).toISOString() }), ...(row.ending && { ending: true }), ...(row.status === "past_due" && { late: true }),
  };
  const launch = launchTime();
  if (launch === null || now < launch) return { plan: "pilot", pro: true };
  // People who were here before launch get their week from launch day.
  const ends = Math.max(Date.parse(createdAt), launch) + TRIAL_DAYS * DAY;
  return now < ends ? { plan: "trial", pro: true, trialEndsAt: new Date(ends).toISOString() } : { plan: "free", pro: false };
}
export const planFor = async (user: Pick<UserRow, "id" | "created_at">): Promise<Plan> => planFrom(await planRow(user.id), user.created_at);

/** The plan behind an extension's or browser's session. Sessions without a workspace are testers. */
export async function planForSession(userId: string | null | undefined): Promise<Plan> {
  if (!userId || (launchTime() === null && !paymentsOn())) return { plan: "pilot", pro: true };
  const user = await db().userById(userId);
  return user ? planFor(user) : { plan: "pilot", pro: true };
}

/**
 * A note the extension shows the AI Worker, so it knows what this person is on without asking us. It names no one and lasts a day.
 * Needs PLAN_SECRET here and on the Worker.
 */
export function planNote(plan: Plan, now = Date.now()): string | undefined {
  const secret = env("PLAN_SECRET");
  if (!secret) return undefined;
  const body = `${plan.plan}.${Math.floor((now + DAY) / 1000)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("hex")}`;
}

// ---------- Stripe ----------
interface Subscription {
  id: string; status: string; customer: string; cancel_at_period_end: boolean; cancel_at: number | null; metadata: Record<string, string>;
  current_period_end?: number; items: { data: { current_period_end?: number; price: { recurring: { interval: string } | null } }[] };
}
interface Checkout {
  id: string; url: string | null; mode: "payment" | "subscription"; status: string; payment_status: string; customer: string | null;
  client_reference_id: string | null; metadata: Record<string, string>; subscription: string | null; payment_intent: string | null;
}

async function stripe<T>(path: string, params?: Record<string, string>, method = params ? "POST" : "GET"): Promise<T> {
  const res = await fetch(API + path, {
    method, signal: AbortSignal.timeout(15_000), cache: "no-store",
    headers: { authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`, "stripe-version": API_VERSION, ...(params && { "content-type": "application/x-www-form-urlencoded" }) },
    body: params && new URLSearchParams(params).toString(),
  }).catch(() => { throw new HttpError(502, "payments_unreachable", "The payment page didn’t answer. Let’s try again."); });
  const data = await res.json().catch(() => ({})) as T & { error?: { code?: string; type?: string; message?: string } };
  if (!res.ok) {
    console.error("stripe_error", path.replace(/_[A-Za-z0-9]{6,}/g, "_…"), res.status, data.error?.type, data.error?.code, data.error?.message);
    throw Object.assign(new HttpError(502, "payments_failed", "That didn’t go through, and nothing changed. Let’s try again."), { stripe: data.error?.code });
  }
  return data;
}

/** Places left on the offers that run out. */
export async function placesLeft(): Promise<{ founding: number; lifetime: number }> {
  const taken = async (plan: "founding" | "lifetime") => {
    try { return (await db().find<PlanRow>("bodi_plans", { plan, status: ["active", "past_due"] })).length; } catch (e) { if (schemaBehind(e)) return 0; throw e; }
  };
  const [f, l] = await Promise.all([taken("founding"), taken("lifetime")]);
  return { founding: Math.max(0, OFFERS.founding.places! - f), lifetime: Math.max(0, OFFERS.lifetime.places! - l) };
}

/** The address of a Stripe page where this person can pay for this offer. */
export async function checkout(user: UserRow, offer: Offer, currency: Currency, origin: string): Promise<string> {
  if (!paymentsOn()) throw new HttpError(503, "payments_off", "Paying isn’t switched on yet.");
  const o = OFFERS[offer];
  const row = await needsLatestSchema(async () => (await db().find<PlanRow>("bodi_plans", { id: user.id }))[0] ?? null);
  const has = row && row.status !== "ended";
  if (has && (row.plan === "lifetime" || offer !== "lifetime")) throw new HttpError(409, "already_pro", "You already have Pro.");
  if (o.places && (await placesLeft())[offer as "founding" | "lifetime"] < 1) throw new HttpError(409, "sold_out", "The last of those just went. The other plans are still here.");
  const once = o.billing === "once";
  const managed = env("STRIPE_MANAGED_PAYMENTS").toLowerCase() !== "off";
  const session = await stripe<Checkout>("/checkout/sessions", {
    mode: once ? "payment" : "subscription",
    client_reference_id: user.id, "metadata[offer]": offer,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": currency,
    "line_items[0][price_data][unit_amount]": String(o[currency]),
    "line_items[0][price_data][tax_behavior]": "inclusive",
    "line_items[0][price_data][product_data][name]": o.name,
    "line_items[0][price_data][product_data][tax_code]": TAX_CODE,
    ...(once ? { "payment_intent_data[metadata][user]": user.id } : {
      "line_items[0][price_data][recurring][interval]": o.billing,
      "subscription_data[metadata][user]": user.id, "subscription_data[metadata][plan]": o.plan,
    }),
    // With Managed Payments Stripe is the seller: it works out, collects and pays VAT and sales tax everywhere.
    ...(managed ? { "managed_payments[enabled]": "true" } : { "automatic_tax[enabled]": "true" }),
    ...(row?.customer && { customer: row.customer }),
    success_url: `${origin}/account?paid={CHECKOUT_SESSION_ID}#plan`,
    cancel_url: `${origin}/account#plan`,
  });
  if (!session.url) throw new HttpError(502, "payments_failed", "The payment page didn’t open. Let’s try again.");
  return session.url;
}

async function put(id: string, row: Omit<PlanRow, "id" | "updated_at">) {
  const next = { ...row, updated_at: new Date().toISOString() };
  if (!(await db().change("bodi_plans", { id }, next)).length) await db().add("bodi_plans", { id, ...next });
}

async function applySubscription(ref: string) {
  const sub = await stripe<Subscription>(`/subscriptions/${encodeURIComponent(ref)}`);
  const userId = sub.metadata.user;
  if (!userId || !(await db().userById(userId))) return;
  const status = sub.status === "active" || sub.status === "trialing" ? "active" : sub.status === "past_due" ? "past_due" : "ended";
  const [have] = await db().find<PlanRow>("bodi_plans", { id: userId });
  // An older subscription ending must not take away what replaced it.
  if (have && have.reference !== sub.id && have.status !== "ended" && (have.plan === "lifetime" || status === "ended")) return;
  if (!have && status === "ended") return;
  const item = sub.items.data[0], end = item?.current_period_end ?? sub.current_period_end ?? sub.cancel_at;
  await put(userId, {
    plan: sub.metadata.plan === "founding" ? "founding" : "pro", status, billing: item?.price.recurring?.interval === "year" ? "year" : "month",
    customer: sub.customer, reference: sub.id, renews_at: end ? new Date(end * 1000).toISOString() : null, ending: sub.cancel_at_period_end || !!sub.cancel_at,
  });
}

/** Look at a finished checkout and give the person what they paid for. `only` refuses anyone else's. */
export async function applyCheckout(ref: string, only?: string) {
  const s = await stripe<Checkout>(`/checkout/sessions/${encodeURIComponent(ref)}`);
  const userId = s.client_reference_id;
  if (!userId || (only && userId !== only)) throw new HttpError(404, "not_found");
  if (s.status !== "complete" || s.payment_status === "unpaid") return;
  if (s.mode === "subscription") { if (s.subscription) await applySubscription(s.subscription); return; }
  if (s.metadata.offer !== "lifetime" || !s.payment_intent || !(await db().userById(userId))) return;
  const [have] = await db().find<PlanRow>("bodi_plans", { id: userId });
  if (have?.reference === s.payment_intent) return; // seen before, and perhaps refunded since
  await put(userId, { plan: "lifetime", status: "active", billing: "once", customer: s.customer, reference: s.payment_intent, renews_at: null, ending: false });
  // Paying once replaces paying every month.
  if (have && have.status !== "ended" && have.billing !== "once") await endNow(have.reference);
}

async function endNow(subscription: string) {
  try { await stripe(`/subscriptions/${encodeURIComponent(subscription)}`, undefined, "DELETE"); }
  catch (e) { if ((e as { stripe?: string }).stripe !== "resource_missing") throw e; }
}
/** Before an account is deleted: stop charging it. */
export async function stopPaying(userId: string) {
  const row = await planRow(userId);
  if (row && row.status !== "ended" && row.billing !== "once") await endNow(row.reference);
}
/** Stop at the end of what's paid for, or carry on after all. */
export async function setEnding(userId: string, ending: boolean) {
  const row = await planRow(userId);
  if (!row || row.status === "ended" || row.billing === "once") throw new HttpError(409, "no_subscription", "There’s no subscription to change.");
  await stripe(`/subscriptions/${encodeURIComponent(row.reference)}`, { cancel_at_period_end: String(ending) });
  await applySubscription(row.reference);
}
/** Stripe's own page for cards and receipts. */
export async function portal(userId: string, origin: string): Promise<string> {
  const row = await planRow(userId);
  if (!row?.customer) throw new HttpError(409, "no_subscription", "There’s nothing to show yet.");
  return (await stripe<{ url: string }>("/billing_portal/sessions", { customer: row.customer, return_url: `${origin}/account#plan` })).url;
}

// ---------- webhooks ----------
const TOLERANCE_S = 300;
export function verifySignature(raw: string, header: string | null, secret: string, now = Date.now()): boolean {
  const parts = (header ?? "").split(",").map((p) => p.split("=", 2));
  const t = parts.find(([k]) => k === "t")?.[1];
  if (!t || !/^\d{1,12}$/.test(t) || Math.abs(now / 1000 - Number(t)) > TOLERANCE_S) return false;
  const want = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return parts.some(([k, v]) => k === "v1" && !!v && safeEqual(v, want));
}
export async function handleWebhook(raw: string, header: string | null) {
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!secret || !verifySignature(raw, header, secret)) throw new HttpError(400, "bad_signature");
  const event = JSON.parse(raw) as { type: string; data: { object: { id: string; payment_intent?: string | null; refunded?: boolean } } };
  const { id, payment_intent, refunded } = event.data.object;
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    await applyCheckout(id).catch((e) => { if (!(e instanceof HttpError && e.status === 404)) throw e; });
  } else if (/^customer\.subscription\.(created|updated|deleted|paused|resumed)$/.test(event.type)) await applySubscription(id);
  // A refunded Lifetime ends. A refunded month doesn't: cancelling is separate.
  else if (event.type === "charge.refunded" && refunded && payment_intent) {
    await db().change("bodi_plans", { reference: payment_intent, billing: "once" }, { status: "ended", updated_at: new Date().toISOString() });
  }
}
