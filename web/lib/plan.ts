// Free and Pro, in one place. Safe to use in the browser.
export type PlanName = "free" | "trial" | "pro" | "founding" | "lifetime" | "pilot";
export type Offer = "monthly" | "yearly" | "founding" | "lifetime";
export type Currency = "gbp" | "usd";

/** What someone is on. `pilot` is everyone before launch: all of Pro, free. */
export interface Plan {
  plan: PlanName; pro: boolean;
  trialEndsAt?: string;
  billing?: "month" | "year" | "once";
  /** When it renews, or ends if `ending`. */
  renewsAt?: string; ending?: boolean;
  /** The last payment failed and Stripe is trying again. */
  late?: boolean;
}

export const TRIAL_DAYS = 7;
export const FREE = { setups: 1, chats: 10, insightDays: 7, agents: 1 } as const;

/** In pence and cents, tax included: what the site says is what people pay. */
export const OFFERS: Record<Offer, { name: string; plan: "pro" | "founding" | "lifetime"; billing: "month" | "year" | "once"; gbp: number; usd: number; places?: number }> = {
  monthly: { name: "Bodi Pro", plan: "pro", billing: "month", gbp: 799, usd: 999 },
  yearly: { name: "Bodi Pro, yearly", plan: "pro", billing: "year", gbp: 4999, usd: 5999 },
  founding: { name: "Bodi Pro, founding member", plan: "founding", billing: "month", gbp: 399, usd: 499, places: 500 },
  lifetime: { name: "Bodi Lifetime", plan: "lifetime", billing: "once", gbp: 6999, usd: 8900, places: 200 },
};
export const isOffer = (v: unknown): v is Offer => typeof v === "string" && Object.hasOwn(OFFERS, v);
export const price = (offer: Offer, currency: Currency) => {
  const n = OFFERS[offer][currency];
  return `${currency === "gbp" ? "£" : "$"}${n % 100 ? (n / 100).toFixed(2) : n / 100}`;
};
/** Pounds here, dollars elsewhere. Stripe shows people their own currency at checkout. */
export const currencyFor = (zone: string): Currency => (/^Europe\/(London|Belfast|Jersey|Guernsey|Isle_of_Man)$/.test(zone) ? "gbp" : "usd");
