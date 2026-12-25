// Running a group: public listing, leaving, removing people, reports, and focus rooms. Joining by invite is in lib/challenges.ts.
import { db } from "./db";
import { HttpError } from "./http";
import { needsLatestSchema } from "./latest-schema";

export interface GroupRow { id: string; owner_id: string; name: string; invite_code: string; is_public?: boolean; about?: string | null }
interface MemberRow { challenge_id: string; user_id: string; joined_at: string }
interface RoomRow { id: string; challenge_id: string; minutes: number; starts_at: string; ends_at: string }
interface RoomMember { room_id: string; user_id: string }

export interface PublicGroup { id: string; name: string; about: string; members: number; joined: boolean; full: boolean }
export interface Room { id: string; minutes: number; startsAt: string; endsAt: string; people: { id: string; name: string | null }[]; joined: boolean }

/** Every member's history is read for the board, so a public group stays a size that people can follow. */
export const PUBLIC_MEMBER_CAP = 50;
/** Different people reporting a group before it leaves the public list until someone has looked at it. */
export const REPORTS_TO_HIDE = 3;
export const ROOM_COUNTDOWN_MS = 90_000;

export async function groupFor(userId: string, id: string): Promise<GroupRow> {
  const [mine, group] = await Promise.all([
    db().find<MemberRow>("group_challenge_members", { challenge_id: id, user_id: userId }), db().find<GroupRow>("group_challenges", { id })]);
  if (!mine.length || !group.length) throw new HttpError(404, "group_not_found", "You’re not in that group.");
  return group[0];
}
export async function ownedGroup(userId: string, id: string) {
  const group = await groupFor(userId, id);
  if (group.owner_id !== userId) throw new HttpError(403, "owner_only", "Only the person who made the group can do that.");
  return group;
}

/** Joins with an invite code. Someone the owner removed stays out. */
export async function joinWithCode(userId: string, code: string): Promise<string> {
  const missing = () => new HttpError(404, "invite_not_found", "That invite code didn’t match a group. Check it and try again.");
  const [group] = await db().find<GroupRow>("group_challenges", { invite_code: code });
  if (!group) throw missing();
  if (group.is_public !== undefined) { // the older database has no list of removed people
    const removed = await db().find("group_removed", { challenge_id: group.id, user_id: userId });
    if (removed.length) throw new HttpError(403, "removed_from_group", "You can’t join this group.");
    if (group.is_public && !(await db().find("group_challenge_members", { challenge_id: group.id, user_id: userId })).length
      && (await db().find("group_challenge_members", { challenge_id: group.id })).length >= PUBLIC_MEMBER_CAP) throw new HttpError(409, "group_full", "That group is full.");
  }
  const id = await db().joinChallenge(userId, code);
  if (!id) throw missing();
  return id;
}

export const publicGroups = (userId: string) => needsLatestSchema(async (): Promise<PublicGroup[]> => {
  const groups = await db().find<GroupRow>("group_challenges", { is_public: true });
  if (!groups.length) return [];
  const ids = groups.map((g) => g.id);
  // One group at a time: a single query for everyone's members could pass the row limit.
  const [members, reports, removed] = await Promise.all([
    Promise.all(ids.map((id) => db().find<MemberRow>("group_challenge_members", { challenge_id: id }))),
    db().find<{ challenge_id: string; reporter_id: string; member_id: string | null }>("group_reports", { challenge_id: ids }),
    db().find<{ challenge_id: string }>("group_removed", { user_id: userId })]);
  return groups.map((g, i) => ({
    id: g.id, name: g.name, about: g.about ?? "", members: members[i].length, joined: members[i].some((m) => m.user_id === userId), full: members[i].length >= PUBLIC_MEMBER_CAP,
  })).filter((g) => !removed.some((r) => r.challenge_id === g.id)
    && new Set(reports.filter((r) => r.challenge_id === g.id && !r.member_id).map((r) => r.reporter_id)).size < REPORTS_TO_HIDE)
    .sort((a, b) => Number(a.full) - Number(b.full) || b.members - a.members).slice(0, 50);
});

/** The rooms running or about to start in these groups. Quietly none on a database without them. */
export async function openRooms(userId: string, groupIds: string[], now = Date.now()): Promise<Map<string, Room>> {
  const out = new Map<string, Room>();
  if (!groupIds.length) return out;
  const rooms = (await db().find<RoomRow>("focus_rooms", { challenge_id: groupIds })).filter((r) => Date.parse(r.ends_at) > now);
  if (!rooms.length) return out;
  const members = await db().find<RoomMember>("focus_room_members", { room_id: rooms.map((r) => r.id) });
  const people = await Promise.all([...new Set(members.map((m) => m.user_id))].map((id) => db().userById(id)));
  const names = new Map(people.filter((p) => !!p).map((p) => [p.id, p.name]));
  for (const r of rooms.sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const inside = members.filter((m) => m.room_id === r.id && names.has(m.user_id));
    out.set(r.challenge_id, {
      id: r.id, minutes: r.minutes, startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(),
      people: inside.map((m) => ({ id: m.user_id, name: names.get(m.user_id) ?? null })), joined: inside.some((m) => m.user_id === userId),
    });
  }
  return out;
}

/** Opens a room with a short countdown, or joins the one that's already open in this group. */
export const openRoom = (userId: string, groupId: string, minutes: number) => needsLatestSchema(async () => {
  await groupFor(userId, groupId);
  const now = Date.now();
  let id = (await openRooms(userId, [groupId], now)).get(groupId)?.id;
  if (!id) {
    // Rooms that are over have done their job.
    const over = (await db().find<RoomRow>("focus_rooms", { challenge_id: groupId })).map((r) => r.id);
    if (over.length) await db().remove("focus_rooms", { id: over });
    const starts = now + ROOM_COUNTDOWN_MS;
    const room = await db().add<RoomRow>("focus_rooms", { challenge_id: groupId, minutes, starts_at: new Date(starts).toISOString(), ends_at: new Date(starts + minutes * 60_000).toISOString() });
    id = room!.id;
  }
  await db().add("focus_room_members", { room_id: id, user_id: userId });
  return id;
});
export const leaveRoom = (userId: string, roomId: string) => needsLatestSchema(async () => {
  await db().remove("focus_room_members", { room_id: roomId, user_id: userId });
  // Nobody left waiting: close it, so the next person starts a fresh countdown.
  if (!(await db().find("focus_room_members", { room_id: roomId })).length) await db().remove("focus_rooms", { id: roomId });
});
