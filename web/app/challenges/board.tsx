"use client";
import { ChevronDown } from "lucide-react";
import { ManageGroup, MemberActions } from "./manage";
import { FocusRoom } from "./room";
import { useEffect, useMemo, useState } from "react";
import { FocusBar } from "../focus-breakdown";
import { Button, ButtonLink, Field, ProgressBar, Segmented } from "../ui";
import type { RankedChallenge, RankedMember } from "@/lib/challenges";
import {
  DAILY_TARGET_MINUTES, SCORE_WEIGHTS, UNMEASURED_CREDIT,
  type ChallengePeriod, type MemberStats, type ScoreKey,
} from "@/lib/challenge-score";

const KEYS = Object.keys(SCORE_WEIGHTS) as ScoreKey[];
const ACTIVITY = [
  ["working", "Working"], ["distracted", "Distracted"], ["idle", "Idle"], ["away", "Away"],
] as const;
const PERIODS: { id: ChallengePeriod; label: string }[] = [{ id: "week", label: "This week" }, { id: "joined", label: "Since joining" }];
const PERIOD_KEY = "bodi.challenges.period";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
function minutes(total: number) {
  if (total < 60) return `${Math.round(total)}m`;
  const h = Math.floor(total / 60), m = Math.round(total % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}
const pct = (n: number | null) => n === null ? "–" : `${n}%`;
function ago(iso: string | null) {
  if (!iso) return "No focus yet";
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
const displayName = (m: RankedMember, viewerId: string) => m.name || (m.id === viewerId ? "You" : "Bodi member");

export function GroupBoard({ group, viewerId, refresh }: { group: RankedChallenge; viewerId: string; refresh: () => Promise<void> }) {
  const [period, setPeriod] = useState<ChallengePeriod>("week");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    const saved = localStorage.getItem(PERIOD_KEY);
    // Restores the viewer's saved choice after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "week" || saved === "joined") setPeriod(saved);
  }, []);
  const choose = (p: ChallengePeriod) => { setPeriod(p); localStorage.setItem(PERIOD_KEY, p); };

  const ranked = useMemo(() => {
    const list = [...group.members].sort((a, b) => b.stats[period].score - a.stats[period].score
      || b.stats[period].creditedMinutes - a.stats[period].creditedMinutes || b.lockIns - a.lockIns);
    // Equal scores share a rank.
    return list.map(m => ({
      member: m, s: m.stats[period],
      rank: 1 + list.filter(other => other.stats[period].score > m.stats[period].score).length,
    }));
  }, [group.members, period]);

  const active = group.members.filter(m => m.focusing).length;
  const you = group.members.find(m => m.id === viewerId);
  const code = group.inviteCode.match(/.{4}/g)!.join("-");
  const copy = async (kind: "link" | "code") => {
    const link = new URL("/challenges", window.location.origin);
    link.searchParams.set("invite", group.inviteCode);
    try {
      await navigator.clipboard.writeText(kind === "link" ? link.href : code);
      setCopyStatus(kind === "link" ? "Invite link copied." : "Invite code copied.");
    } catch {
      setCopyStatus("Copy the invite code from the field above.");
    }
  };
  const toggle = (id: string) => setOpen(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <section className="challenge-board" aria-labelledby="challenge-title">
      <header className="challenge-board-header">
        <div>
          <h2 id="challenge-title">{group.name}</h2>
          <GroupSummary ranked={ranked} active={active} />
        </div>
        <div className="challenge-board-actions">
          <Segmented label="Score period" options={PERIODS} value={period} onChange={choose} />
          <ButtonLink href="/lockin">{you?.focusing ? "Return to focus" : "Start focusing"}</ButtonLink>
        </div>
      </header>

      <FocusRoom group={group} viewerId={viewerId} refresh={refresh} />
      <p className="season">{group.lastWinner ? <><b>{group.lastWinner.id === viewerId ? "You" : group.lastWinner.name || "A Bodi member"}</b> won last week with {group.lastWinner.score}. </> : null}The board starts fresh every Monday.</p>

      <div className="challenge-board-grid">
        <section className="challenge-ranking" aria-labelledby="challenge-ranking-title">
          <h3 id="challenge-ranking-title">Leaderboard</h3>
          <ol>
            {ranked.map(({ member, rank, s }) => {
              const isYou = member.id === viewerId;
              const name = displayName(member, viewerId);
              const expanded = open.has(member.id);
              const panel = `member-${group.id}-${member.id}`;
              return (
                <li key={member.id} data-open={expanded} data-you={isYou}>
                  <button type="button" className="challenge-row" aria-expanded={expanded} aria-controls={panel} onClick={() => toggle(member.id)}>
                    <span className="challenge-rank" >{rank}</span>
                    <span className="avatar" aria-hidden="true">{name.trim().slice(0, 1).toUpperCase()}</span>
                    <span className="challenge-member">
                      <strong>{name}{isYou && member.name && <small> (you)</small>}</strong>
                      <span className="challenge-member-meta">
                        {member.focusing ? <span className="challenge-presence" data-active="true">Focusing now</span> : <span>{ago(s.lastFocusAt)}</span>}
                        <span aria-hidden="true">·</span><span>{minutes(s.creditedMinutes)} focused</span>
                        {s.focusPercent !== null && <><span aria-hidden="true">·</span><span>{s.focusPercent}% focus</span></>}
                        {s.streakDays > 1 && <><span aria-hidden="true">·</span><span>{s.streakDays}-day streak</span></>}
                      </span>
                    </span>
                    <span className="challenge-score"><b>{s.score}</b><small>{" "}/ 100</small></span>
                    <ChevronDown className="chevron" size={18} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                  <div id={panel} hidden={!expanded}>
                    {expanded && <><MemberDetail stats={s} lockIns={member.lockIns} />
                      {!isYou && <MemberActions group={group} member={member.id} name={name} refresh={refresh} />}</>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <aside className="challenge-side">
          <section className="challenge-invite" aria-labelledby="challenge-invite-title">
            <h3 id="challenge-invite-title">Invite friends</h3>
            <Field id="challenge-share-code" label="Invite code">
              <input id="challenge-share-code" value={code} readOnly onFocus={event => event.currentTarget.select()} />
            </Field>
            <div className="challenge-copy">
              <Button size="sm" onClick={() => void copy("link")}>Copy link</Button>
              <Button size="sm" variant="ghost" onClick={() => void copy("code")}>Copy code</Button>
            </div>
            <p className="challenge-message" role="status">{copyStatus}</p>
          </section>
          <ScoreExplainer />
          <ManageGroup group={group} refresh={refresh} />
        </aside>
      </div>
    </section>
  );
}

type Ranked = { member: RankedMember; rank: number; s: MemberStats };

function GroupSummary({ ranked, active }: { ranked: Ranked[]; active: number }) {
  const total = ranked.reduce((sum, r) => sum + r.s.creditedMinutes, 0);
  const sessions = ranked.reduce((sum, r) => sum + r.s.sessions, 0);
  const measured = ranked.reduce((a, r) => ({ working: a.working + r.s.activity.working, all: a.all + r.s.activity.working + r.s.activity.distracted + r.s.activity.idle + r.s.activity.away }), { working: 0, all: 0 });
  const groupPercent = measured.all >= 60 ? Math.round((measured.working / measured.all) * 100) : null;

  return <p>{plural(ranked.length, "member")}, {active ? <span className="challenge-presence">{active} focusing now</span> : "nobody focusing right now"}.
    {sessions > 0 && ` ${minutes(total)} together over ${plural(sessions, "session")}${groupPercent === null ? "" : `, ${groupPercent}% of it on task`}.`}</p>;
}

const LABELS: Record<ScoreKey, string> = {
  quality: "Focus quality", volume: "Focus time", followThrough: "Follow-through", control: "Distraction control", consistency: "Consistency",
};

function MemberDetail({ stats: s, lockIns }: { stats: MemberStats; lockIns: number }) {
  const measuredTotal = s.activity.working + s.activity.distracted + s.activity.idle + s.activity.away;
  const maxDay = Math.max(DAILY_TARGET_MINUTES, ...s.daily.map(d => d.minutes));
  const facts: [string, string][] = [
    ["Sessions", `${s.sessions}`],
    ["Finished on time", s.completionRate === null ? "–" : `${s.completed} (${s.completionRate}%)`],
    ["Stopped early", `${s.stopped}`],
    ["Avg session", s.averageSessionMinutes === null ? "–" : minutes(s.averageSessionMinutes)],
    ["Longest session", s.longestSessionMinutes ? minutes(s.longestSessionMinutes) : "–"],
    ["Best focus %", pct(s.bestFocusPercent)],
    ["Breaks taken", `${s.breaks}`],
    ["Current streak", plural(s.streakDays, "day")],
    ["Active days", `${s.activeDays} of ${s.days}`],
    ["Challenge points", `${lockIns}`],
  ];

  return (
    <div className="challenge-detail">
      <section className="challenge-breakdown" aria-label="Score breakdown">
        <h4>Score breakdown</h4>
        <table>
          <thead><tr><th scope="col">Part</th><th scope="col" className="num">Points</th></tr></thead>
          <tbody>
            {s.components.map(c => (
              <tr key={c.key}>
                <th scope="row">
                  {c.label}{c.ratio === null && <small>Not measured</small>}
                  <ProgressBar value={s.sessions ? c.points / c.weight : 0} label={c.label} />
                </th>
                <td className="num"><b>{s.sessions ? c.points.toFixed(1) : "0"}</b><small> / {c.weight}</small></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row">Focus Score</th><td className="num"><b>{s.score}</b><small> / 100</small></td></tr></tfoot>
        </table>
      </section>

      <div className="challenge-detail-side">
        {measuredTotal >= 60 && (
          <section aria-label="Measured time">
            <h4>Measured time <small>{minutes(measuredTotal / 60)}</small></h4>
            <FocusBar activity={s.activity} />
            <ul className="focus-legend">
              {ACTIVITY.map(([k, l]) => <li key={k}><i data-kind={k} aria-hidden="true" /><span>{l}</span><b>{minutes(s.activity[k] / 60)}</b></li>)}
            </ul>
          </section>
        )}

        <section aria-label="Distractions">
          <h4>Distractions <small>{s.distractions ? `${plural(s.distractions, "off-task page")}${s.distractionsPerHour === null ? "" : `, ${s.distractionsPerHour} an hour`}` : "None logged"}</small></h4>
        </section>

        <section aria-label="Focus time over the last 7 days">
          <h4>Last 7 days <small>Line at {DAILY_TARGET_MINUTES} min a day</small></h4>
          <div className="challenge-days" style={{ ["--goal" as string]: `${(DAILY_TARGET_MINUTES / maxDay) * 100}%` }}>
            {s.daily.map((d, i) => {
              const label = i === 6 ? "Today" : new Date(`${d.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short" });
              return (
                <div key={d.date} className="challenge-day" title={`${label}: ${minutes(d.minutes)}${d.focusPercent === null ? "" : `, ${d.focusPercent}% focus`}`}>
                  <span><i style={{ height: `${(d.minutes / maxDay) * 100}%` }} data-met={d.minutes >= DAILY_TARGET_MINUTES} /></span>
                  <small>{label}</small>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <details className="fold">
        <summary>Session stats</summary>
        <dl className="challenge-facts">
          {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </details>
    </div>
  );
}

function ScoreExplainer() {
  const descriptions: Record<ScoreKey, string> = {
    quality: "Share of measured time spent working",
    volume: `Focus time toward ${DAILY_TARGET_MINUTES} min/day`,
    followThrough: "Sessions finished on time",
    control: "Distractions per measured hour",
    consistency: "Days you focused",
  };
  return (
    <details className="fold">
      <summary>How scoring works</summary>
      <ul>
        {KEYS.map(k => (
          <li key={k}>
            <span className="challenge-part">{LABELS[k]}<b>{SCORE_WEIGHTS[k]} pts</b></span>
            <small>{descriptions[k]}</small>
          </li>
        ))}
      </ul>
      <p className="challenge-note">Unmeasured parts earn {UNMEASURED_CREDIT * 100}% once you start a session. Use the Bodi extension to measure focus.</p>
    </details>
  );
}
