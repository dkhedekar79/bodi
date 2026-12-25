import { clerkOn } from "@/lib/clerk";
import { db } from "@/lib/db";
import { json, readJson, route, rateLimit, HttpError } from "@/lib/http";
import { cleanName, publicUser, startLogin, TERMS_VERSION, userFromRequest, workspace } from "@/lib/accounts";

// Start Bodi in this browser without an account: only where Clerk isn't set up (see /api/account for the rest).
// Creates a private workspace and ties it to the browser with an httpOnly cookie. Calling it again keeps the same workspace.
export const POST = route(async (req) => {
  const body = await readJson(req);
  const existing = await userFromRequest(req);
  if (existing) return json({ user: publicUser(existing) });
  if (clerkOn()) throw new HttpError(403, "account_required", "Create an account or log in to start.");
  rateLimit(req, "start", 20, 60 * 60_000);
  if (body.acceptTerms !== true) throw new HttpError(400, "terms_required", "Please agree to the Terms and Privacy Policy to continue.");
  const user = await db().createUser({ name: cleanName(body.name), terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() });
  await workspace(user);
  return startLogin(json({ user: publicUser(user) }, 201), user);
});
