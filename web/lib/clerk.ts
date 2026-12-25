import "server-only";
// Who someone is, according to Clerk. Bodi keeps its own login cookie (lib/accounts.ts); Clerk is asked
// only when that cookie is handed out or an account is deleted. There is deliberately no clerkMiddleware():
// it would put Clerk's development redirects in front of the public landing page.
import { createClerkClient } from "@clerk/nextjs/server";
import { HttpError } from "./http";

const keys = () => ({ publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, secretKey: process.env.CLERK_SECRET_KEY });

/** Accounts are switched on by setting both keys. Without them Bodi starts without an account, as before. */
export function clerkOn(): boolean {
  const { publishableKey, secretKey } = keys();
  return !!(publishableKey && secretKey);
}

/** The Clerk user behind this request's `Authorization: Bearer <session token>`, or a 401. */
export async function clerkUserId(req: Request): Promise<string> {
  if (!clerkOn()) throw new HttpError(503, "accounts_unavailable", "Accounts aren’t switched on yet.");
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const origin = req.headers.get("origin");
  if (!token || !origin) throw new HttpError(401, "not_signed_in", "Log in first.");
  // Only the token goes to Clerk's check, so a stale Clerk cookie can't stand in for it. The token must have
  // been issued to a page on this origin; userFromRequest separately checks that the origin is this site.
  const state = await createClerkClient(keys()).authenticateRequest(
    new Request(req.url, { headers: { authorization: `Bearer ${token}` } }),
    { authorizedParties: [origin], jwtKey: process.env.CLERK_JWT_KEY },
  );
  const id = state.toAuth()?.userId;
  if (!id) throw new HttpError(401, "not_signed_in", "Log in first.");
  return id;
}

export async function deleteClerkUser(id: string) {
  await createClerkClient(keys()).users.deleteUser(id);
}
