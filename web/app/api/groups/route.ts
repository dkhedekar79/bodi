import { requireUser } from "@/lib/accounts";
import { isUuid } from "@/lib/core-ids";
import { db } from "@/lib/db";
import { groupFor, joinWithCode, leaveRoom, openRoom, ownedGroup, publicGroups, type GroupRow } from "@/lib/groups";
import { HttpError, json, rateLimit, readJson, route } from "@/lib/http";
import { needsLatestSchema } from "@/lib/latest-schema";

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Public groups to join. */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `groups-read:${user.id}`, 60, 60_000);
  return json({ groups: await publicGroups(user.id) });
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `groups-write:${user.id}`, 30, 60_000);
  const body = await readJson(req, 2048);
  const { action, id } = body;
  if (!isUuid(id)) throw new HttpError(400, "invalid_group");
  switch (action) {
    case "join": return needsLatestSchema(async () => {
      const [group] = await db().find<GroupRow>("group_challenges", { id, is_public: true });
      if (!group) throw new HttpError(404, "group_not_found", "That group isn’t open any more.");
      return json({ id: await joinWithCode(user.id, group.invite_code) });
    });
    case "leave": {
      const group = await groupFor(user.id, id);
      if (group.owner_id === user.id) throw new HttpError(409, "owner_cannot_leave", "You made this group. Delete it if you’re done with it.");
      await db().remove("group_challenge_members", { challenge_id: id, user_id: user.id });
      return json({ ok: true });
    }
    case "delete": {
      await ownedGroup(user.id, id);
      await db().remove("group_challenges", { id });
      return json({ ok: true });
    }
    case "publish": {
      await ownedGroup(user.id, id);
      const about = line(body.about, 200);
      if (body.public === true && !about) throw new HttpError(400, "about_required", "Say in a line who the group is for.");
      await needsLatestSchema(() => db().change("group_challenges", { id }, { is_public: body.public === true, about: about || null }));
      return json({ ok: true });
    }
    case "remove": {
      await ownedGroup(user.id, id);
      if (!isUuid(body.member) || body.member === user.id) throw new HttpError(400, "invalid_member");
      const member = body.member;
      await needsLatestSchema(async () => {
        await db().add("group_removed", { challenge_id: id, user_id: member });
        await db().remove("group_challenge_members", { challenge_id: id, user_id: member });
      });
      return json({ ok: true });
    }
    case "report": {
      const reason = line(body.reason, 500);
      if (!reason) throw new HttpError(400, "reason_required", "Say what’s wrong.");
      if (body.member !== undefined && !isUuid(body.member)) throw new HttpError(400, "invalid_member");
      await needsLatestSchema(async () => {
        const [group] = await db().find<GroupRow>("group_challenges", { id });
        if (!group) throw new HttpError(404, "group_not_found", "That group isn’t there any more.");
        if (!group.is_public) await groupFor(user.id, id);
        await db().add("group_reports", { challenge_id: id, reporter_id: user.id, member_id: body.member ?? null, reason });
      });
      return json({ ok: true }, 201);
    }
    case "room": {
      const minutes = Number(body.minutes);
      if (![25, 45, 60, 90].includes(minutes)) throw new HttpError(400, "invalid_minutes");
      return json({ room: await openRoom(user.id, id, minutes) });
    }
    case "leave-room": {
      await leaveRoom(user.id, id);
      return json({ ok: true });
    }
    default: throw new HttpError(400, "invalid_action");
  }
});
