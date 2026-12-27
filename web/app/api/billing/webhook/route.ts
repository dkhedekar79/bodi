import { handleWebhook } from "@/lib/billing";
import { HttpError, json, route } from "@/lib/http";

export const maxDuration = 30;

/** Stripe says something changed. An error here makes Stripe try again later. */
export const POST = route(async (req) => {
  const raw = await req.text();
  if (raw.length > 500_000) throw new HttpError(413, "payload_too_large");
  await handleWebhook(raw, req.headers.get("stripe-signature"));
  return json({ received: true });
});
