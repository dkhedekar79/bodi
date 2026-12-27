import { db } from "@/lib/db";
import { requireUser, TERMS_VERSION } from "@/lib/accounts";
import { applyCheckout, checkout, launchTime, paymentsOn, placesLeft, planFor, portal, setEnding } from "@/lib/billing";
import { HttpError, json, rateLimit, readJson, route } from "@/lib/http";
import { isOffer } from "@/lib/plan";

export const maxDuration = 30;
const siteOf = (req: Request) => new URL(req.headers.get("origin")!).origin; // requireUser has checked it is this site

/** The person's plan, and what they could buy if buying is switched on. */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const on = paymentsOn();
  const [plan, left] = await Promise.all([planFor(user), on ? placesLeft() : null]);
  const launch = launchTime();
  return json({ plan, selling: on, left, launched: launch !== null && launch <= Date.now() });
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `billing:${user.id}`, 20, 10 * 60_000);
  const body = await readJson(req);
  if (body.action === "buy") {
    if (!isOffer(body.offer)) throw new HttpError(400, "invalid_offer");
    const url = await checkout(user, body.offer, body.currency === "gbp" ? "gbp" : "usd", siteOf(req));
    // The page says that paying means agreeing to the Terms, which now cover paid plans.
    if (user.terms_version !== TERMS_VERSION) await db().updateUser(user.id, { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() });
    return json({ url });
  }
  if (body.action === "paid") {
    if (typeof body.session !== "string" || !/^cs_[A-Za-z0-9_]{10,200}$/.test(body.session)) throw new HttpError(400, "invalid_session");
    await applyCheckout(body.session, user.id);
  } else if (body.action === "cancel" || body.action === "keep") await setEnding(user.id, body.action === "cancel");
  else if (body.action === "manage") return json({ url: await portal(user.id, siteOf(req)) });
  else throw new HttpError(400, "invalid_action");
  return json({ plan: await planFor(user) });
});
