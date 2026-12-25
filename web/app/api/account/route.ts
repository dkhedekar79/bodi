import { clerkUserId } from "@/lib/clerk";
import { cleanName, endLogin, publicUser, switchLogin, TERMS_VERSION, userFromRequest, workspace } from "@/lib/accounts";
import { db, type UserRow } from "@/lib/db";
import { HttpError, json, rateLimit, readJson, route } from "@/lib/http";

/** A database without the clerk_user_id column (schema not re-run yet) can't look accounts up. */
function needsSchema(e: unknown): never {
  if (/clerk_user_id/.test((e as Error)?.message ?? "")) {
    console.error("accounts_schema_missing: re-run the schema file");
    throw new HttpError(503, "accounts_unavailable", "Accounts aren’t ready yet. Try again later.");
  }
  throw e;
}

// Open the workspace that belongs to the logged-in Clerk account. The first time, that is the one already in
// this browser if nobody owns it (so its history is kept), otherwise a new one once the Terms are agreed to.
export const POST = route(async (req) => {
  rateLimit(req, "account", 60, 10 * 60_000);
  const body = await readJson(req);
  // Also refuses requests from other sites, before anything is linked.
  const here = await userFromRequest(req);
  const clerkId = await clerkUserId(req);
  const enter = async (user: UserRow, status = 200) => switchLogin(req, json({ user: publicUser(user) }, status), user);

  const mine = await db().userByClerkId(clerkId).catch(needsSchema);
  if (mine) return here?.id === mine.id ? json({ user: publicUser(mine) }) : enter(mine);

  if (here && !here.clerk_user_id && await db().claimUser(here.id, clerkId)) return enter({ ...here, clerk_user_id: clerkId });

  if (body.acceptTerms !== true) throw new HttpError(409, "terms_required", "Please agree to the Terms and Privacy Policy to continue.");
  const made = await db().createUser({ name: cleanName(body.name), terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() });
  if (!await db().claimUser(made.id, clerkId)) {
    // Another tab finished first: use its workspace and drop this empty one.
    await db().deleteUser(made.id);
    const winner = await db().userByClerkId(clerkId);
    if (!winner) throw new Error("account workspace missing");
    return enter(winner);
  }
  const user = { ...made, clerk_user_id: clerkId };
  await workspace(user);
  return enter(user, 201);
});

// Log out of Bodi in this browser. The page logs out of Clerk as well.
export const DELETE = route(async (req) => {
  // Refuses requests from other sites.
  await userFromRequest(req);
  return endLogin(req, json({ ok: true }));
});
