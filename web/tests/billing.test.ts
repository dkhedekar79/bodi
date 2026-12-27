import { createHmac } from "crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as billing from "@/app/api/billing/route";
import * as webhook from "@/app/api/billing/webhook/route";
import { DELETE as deleteMe, GET as me } from "@/app/api/me/route";
import { POST as start } from "@/app/api/start/route";
import { planFrom, planNote, verifySignature } from "@/lib/billing";
import { price } from "@/lib/plan";

const host = "bodi.test", DAY = 86400_000;
const req = (path: string, cookie = "", body?: unknown, method = body === undefined ? "GET" : "POST") => new Request(`https://${host}/api/${path}`, {
  method, headers: { host, cookie, origin: `https://${host}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});
const person = async () => { const cookie = (await start(req("start", "", { name: "Sam", acceptTerms: true }))).headers.getSetCookie()[0].split(";")[0]; return { cookie, id: (await (await me(req("me", cookie))).json()).user.id as string }; };
const plan = async (cookie: string) => (await (await billing.GET(req("billing", cookie))).json()).plan;
const act = async (cookie: string, body: Record<string, unknown>) => { const r = await billing.POST(req("billing", cookie, body)); return { status: r.status, body: await r.json() }; };

// A stand-in for Stripe that holds what the tests put in it.
const things = new Map<string, Record<string, unknown>>();
const calls: { method: string; path: string; form: URLSearchParams }[] = [];
const subscription = (id: string, user: string, over: Record<string, unknown> = {}) => ({ id, status: "active", customer: "cus_1", cancel_at_period_end: false, cancel_at: null, metadata: { user, plan: "pro" },
  items: { data: [{ current_period_end: 1_900_000_000, price: { recurring: { interval: "month" } } }] }, ...over });
beforeEach(() => {
  things.clear(); calls.length = 0;
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x"); vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_x");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace("https://api.stripe.com/v1", ""), form = new URLSearchParams(String(init.body ?? "")), method = init.method!;
    calls.push({ method, path, form });
    if (path === "/checkout/sessions" || path === "/billing_portal/sessions") return Response.json({ id: "cs_test_1", url: "https://checkout.stripe.com/x" });
    const id = path.split("/").pop()!, thing = things.get(id);
    if (!thing) return Response.json({ error: { code: "resource_missing" } }, { status: 404 });
    if (method === "DELETE") thing.status = "canceled";
    if (form.has("cancel_at_period_end")) thing.cancel_at_period_end = form.get("cancel_at_period_end") === "true";
    return Response.json(thing);
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const tell = async (type: string, object: Record<string, unknown>, secret = "whsec_x", at = Date.now()) => {
  const raw = JSON.stringify({ type, data: { object } }), t = Math.floor(at / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return (await webhook.POST(new Request(`https://${host}/api/billing/webhook`, { method: "POST", headers: { "stripe-signature": `t=${t},v1=${v1}` }, body: raw }))).status;
};
const paid = (id: string, user: string, over: Record<string, unknown> = {}) => things.set(id, { id, mode: "subscription", status: "complete", payment_status: "paid", client_reference_id: user, subscription: "sub_1", metadata: { offer: "monthly" }, ...over });

it("limits nobody until launch day, then gives everyone a week", () => {
  const now = Date.parse("2027-01-10T12:00:00Z"), joined = "2026-12-01T00:00:00Z";
  expect(planFrom(null, joined, now)).toEqual({ plan: "pilot", pro: true });
  vi.stubEnv("BODI_LAUNCH", "2027-01-08");
  expect(planFrom(null, joined, now)).toEqual({ plan: "trial", pro: true, trialEndsAt: "2027-01-15T00:00:00.000Z" });
  expect(planFrom(null, joined, now + 5 * DAY)).toEqual({ plan: "free", pro: false });
  expect(planFrom(null, "2027-02-01T00:00:00Z", Date.parse("2027-02-07"))).toMatchObject({ plan: "trial" });
  expect(planFrom(null, joined, Date.parse("2027-01-07"))).toMatchObject({ plan: "pilot" });
});

it("sells nothing without the keys", async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  const { cookie } = await person();
  expect(await (await billing.GET(req("billing", cookie))).json()).toMatchObject({ selling: false, launched: false, plan: { plan: "pilot" } });
  expect((await act(cookie, { action: "buy", offer: "monthly" })).status).toBe(503);
  expect(calls).toEqual([]);
});

it("sends people to Stripe with the price the site shows, tax included", async () => {
  const { cookie, id } = await person();
  expect(price("monthly", "gbp")).toBe("£7.99");
  expect(price("lifetime", "usd")).toBe("$89");
  expect((await act(cookie, { action: "buy", offer: "yearly", currency: "gbp" })).body.url).toContain("stripe.com");
  const f = calls[0].form;
  expect([f.get("mode"), f.get("client_reference_id"), f.get("line_items[0][price_data][unit_amount]"), f.get("line_items[0][price_data][currency]"), f.get("line_items[0][price_data][recurring][interval]")]).toEqual(["subscription", id, "4999", "gbp", "year"]);
  expect([f.get("line_items[0][price_data][tax_behavior]"), f.get("managed_payments[enabled]"), f.has("automatic_tax[enabled]")]).toEqual(["inclusive", "true", false]);
  expect(f.toString()).not.toContain("Sam");
  expect((await act(cookie, { action: "buy", offer: "free" })).status).toBe(400);
  await act(cookie, { action: "buy", offer: "lifetime" });
  expect([calls[1].form.get("mode"), calls[1].form.has("subscription_data[metadata][user]")]).toEqual(["payment", false]);
});

it("turns Pro on when paid, and only for the person who paid", async () => {
  const [a, b] = [await person(), await person()];
  things.set("sub_1", subscription("sub_1", a.id)); paid("cs_test_paid0001", a.id);
  expect((await act(b.cookie, { action: "paid", session: "cs_test_paid0001" })).status).toBe(404);
  expect((await act(a.cookie, { action: "paid", session: "cs_test_paid0001" })).body.plan).toEqual({ plan: "pro", pro: true, billing: "month", renewsAt: "2030-03-17T17:46:40.000Z" });
  expect(await plan(b.cookie)).toMatchObject({ plan: "pilot" });
  expect((await act(a.cookie, { action: "buy", offer: "monthly" })).status).toBe(409);
  // cancelling keeps what's paid for, and can be taken back
  expect((await act(a.cookie, { action: "cancel" })).body.plan).toMatchObject({ plan: "pro", ending: true });
  expect((await act(a.cookie, { action: "keep" })).body.plan.ending).toBeUndefined();
  expect((await act(b.cookie, { action: "cancel" })).status).toBe(409);
  // a failed payment, then the end
  things.get("sub_1")!.status = "past_due";
  expect(await tell("customer.subscription.updated", { id: "sub_1" })).toBe(200);
  expect(await plan(a.cookie)).toMatchObject({ pro: true, late: true });
  things.get("sub_1")!.status = "canceled";
  await tell("customer.subscription.deleted", { id: "sub_1" });
  expect(await plan(a.cookie)).toEqual({ plan: "pilot", pro: true });
});

it("lets Lifetime replace a subscription, survive its end, and stop when refunded", async () => {
  const { cookie, id } = await person();
  things.set("sub_1", subscription("sub_1", id)); paid("cs_test_month001", id);
  await tell("checkout.session.completed", { id: "cs_test_month001" });
  paid("cs_test_life0001", id, { mode: "payment", subscription: null, payment_intent: "pi_1", metadata: { offer: "lifetime" } });
  await tell("checkout.session.completed", { id: "cs_test_life0001" });
  expect(await plan(cookie)).toEqual({ plan: "lifetime", pro: true, billing: "once" });
  expect(things.get("sub_1")!.status).toBe("canceled");
  await tell("customer.subscription.deleted", { id: "sub_1" });
  expect(await plan(cookie)).toMatchObject({ plan: "lifetime" });
  await tell("charge.refunded", { id: "ch_1", payment_intent: "pi_1", refunded: false });
  expect(await plan(cookie)).toMatchObject({ plan: "lifetime" });
  await tell("charge.refunded", { id: "ch_1", payment_intent: "pi_1", refunded: true });
  expect(await plan(cookie)).toMatchObject({ plan: "pilot" });
  // Stripe may repeat the first message; it must not bring the refunded plan back.
  await tell("checkout.session.completed", { id: "cs_test_life0001" });
  expect(await plan(cookie)).toMatchObject({ plan: "pilot" });
});

it("believes only messages Stripe signed, recently", async () => {
  expect(await tell("customer.subscription.updated", { id: "sub_1" }, "whsec_other")).toBe(400);
  expect(await tell("customer.subscription.updated", { id: "sub_1" }, "whsec_x", Date.now() - 10 * 60_000)).toBe(400);
  expect(verifySignature("{}", null, "whsec_x")).toBe(false);
  expect(verifySignature("{}", "t=1,v1=", "whsec_x")).toBe(false);
});

it("stops charging before it deletes an account, and deletes nothing if it can't", async () => {
  const { cookie, id } = await person();
  things.set("sub_1", subscription("sub_1", id)); paid("cs_test_paid0002", id);
  await act(cookie, { action: "paid", session: "cs_test_paid0002" });
  const working = globalThis.fetch;
  vi.stubGlobal("fetch", async () => Response.json({ error: { type: "api_error" } }, { status: 500 }));
  expect((await deleteMe(req("me", cookie, { confirm: "delete" }, "DELETE"))).status).toBe(502);
  expect((await me(req("me", cookie))).status).toBe(200);
  vi.stubGlobal("fetch", working);
  expect((await deleteMe(req("me", cookie, { confirm: "delete" }, "DELETE"))).status).toBe(200);
  expect(things.get("sub_1")!.status).toBe("canceled");
});

it("writes a note the Worker can check, naming no one", () => {
  expect(planNote({ plan: "pro", pro: true })).toBeUndefined();
  vi.stubEnv("PLAN_SECRET", "s3cret");
  const [name, until, sig] = planNote({ plan: "pro", pro: true }, 0)!.split(".");
  expect([name, until]).toEqual(["pro", "86400"]);
  expect(sig).toBe(createHmac("sha256", "s3cret").update("pro.86400").digest("hex"));
});
