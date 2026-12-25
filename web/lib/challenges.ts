import type { Room } from "./groups";
import type { ChallengePeriod, MemberStats } from "./challenge-score";

export interface ChallengeMember {
  id: string;
  name: string | null;
  focusing: boolean;
  lockIns: number;
  /** When the member joined the group; older databases may not send it. */
  joinedAt?: string;
}

/** A member with their Focus Score for each period, as the challenges API returns it. */
export interface RankedMember extends ChallengeMember {
  stats: Record<ChallengePeriod, MemberStats>;
}

export interface RankedChallenge extends Omit<Challenge, "members"> {
  members: RankedMember[];
  /** The viewer made this group. */
  owner: boolean;
  isPublic: boolean;
  about: string;
  /** The block the group is starting, or is in, together. */
  room: Room | null;
  /** Whoever led the board when it reset on Monday. */
  lastWinner: { id: string; name: string | null; score: number } | null;
}

export interface Challenge {
  id: string;
  name: string;
  inviteCode: string;
  members: ChallengeMember[];
}

export function normalizeChallengeCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 32) return null;
  const code = value.toUpperCase().replace(/[\s-]/g, "");
  return /^[ABCDEFGHJKMNPQRSTVWXYZ0-9]{12}$/.test(code) ? code : null;
}
