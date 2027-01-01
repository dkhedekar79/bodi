"use client";
// The walkthrough: opens by itself the first time someone sees the planner, and again from "How it works".
import { ArrowLeft, ArrowRight, CalendarDays, Check, Flag, Clock3, Plus, Split } from "../icons";
import Image from "next/image";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Lantern } from "../scenery";
import { Button, Dialog } from "../ui";

const key = (id: string) => `bodi.planner.tour.${id}`;
const subs = new Set<() => void>();
const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
let shut = false; // for browsers that won't keep the note
export function useTour(id: string | undefined) {
  const seen = useSyncExternalStore(watch, () => { if (!id || shut) return true; try { return localStorage.getItem(key(id)) !== null; } catch { return shut; } }, () => true);
  const [again, setAgain] = useState(false);
  return {
    open: again || !seen, show: () => setAgain(true),
    close: () => { shut = true; try { if (id) localStorage.setItem(key(id), "1"); } catch { /* only for this visit */ } setAgain(false); subs.forEach((f) => f()); },
  };
}

const ICON = { size: 15, strokeWidth: 1.8, "aria-hidden": true } as const;
const Row = ({ at, look, name, note, end, i = 0 }: { at?: string; look: "lit" | "dim" | "cool" | "dot"; name: string; note?: string; end?: ReactNode; i?: number }) =>
  <div className="demo-row" style={{ "--i": i } as React.CSSProperties}>{at && <time>{at}</time>}{look === "dot" ? <i className="thread-dot" /> : <Lantern look={look} />}<span><b>{name}</b>{note && <small>{note}</small>}</span>{end}</div>;

const STEPS: { title: string; lead: string; points: ReactNode[]; demo: ReactNode }[] = [
  {
    title: "Your whole day in one place", lead: "Tasks and calendar events sit on one line, with the free time between them.",
    points: [<>A <b>lantern</b> means it’s worth locking in for. Meetings, breaks and errands get a <b>small dot</b>.</>, <>Anything without a time waits under <b>Any time</b>.</>, <>Look up to a week ahead with the days at the top.</>],
    demo: <><Row at="10:00" look="lit" name="Write the launch post" note="45 min" /><Row at="11:30" look="dot" name="Call with Amira" note="30 min, Work" i={1} /><div className="demo-free" style={{ "--i": 2 } as React.CSSProperties}>1 h 15 min free</div><Row at="13:15" look="lit" name="Fix the checkout bug" note="1 h" i={3} /></>,
  },
  {
    title: "Tell Bodi what needs doing", lead: "Type it, drag how long it takes, press Add. A time and a deadline are optional.",
    points: [<>Press a <b>free gap</b> to add something there, or <b>drag</b> a task into it.</>, <>Press a task to change it. Tick it when it’s done, with Undo if you slip.</>, <>Too big to start? <b>Split into blocks</b> is in its menu.</>, <>The play button takes a task to Home, ready to start.</>, <>If you use an AI assistant, it can suggest steps too. They wait here for your yes. Connect it in <b>Settings</b>.</>],
    demo: <><div className="demo-box"><p>Outline the investor update</p><div><span className="demo-slide"><b>45</b> min<i /></span><span><Clock3 {...ICON} />Any time</span><span><Flag {...ICON} />Due tomorrow</span><em><Plus {...ICON} /></em></div></div>
      <div className="demo-split" style={{ "--i": 2 } as React.CSSProperties}><small><Split {...ICON} />Split into blocks</small><p>Collect the numbers <small>25 min</small></p><p>Draft the three wins <small>45 min</small></p><p>Tidy and send <small>15 min</small></p></div></>,
  },
  {
    title: "Or let him plan it", lead: "Press Plan my day and Bodi finds a time for everything on the list.",
    points: [<>He works around your calendar, inside the hours you choose, with a breather between blocks.</>, <>Deadlines go first. Your longest job goes in the hour you <b>focus best</b>, once he knows it.</>, <>It’s only a suggestion until you press <b>Use this plan</b>. Works for tomorrow too.</>],
    demo: <><div className="demo-press">Plan my day</div><Row at="9:00" look="lit" name="Outline the investor update" note="45 min, due tomorrow" i={1} /><Row at="9:55" look="lit" name="Reply to beta testers" note="25 min" i={2} /><Row at="11:00" look="lit" name="Fix the checkout bug" note="1 h, your best hour" i={3} /></>,
  },
  {
    title: "Bring your calendar in", lead: "Google, Apple, Outlook and Notion all work, through Bodi for Chrome.",
    points: [<>Bodi sorts events into <b>focused work, meeting, break</b> or <b>activity</b>. Change one and he remembers. <b>Focused work</b> gets a lantern on Home too.</>, <>All-day events can become tasks in one press.</>, <>Your calendar links stay in your Chrome. He can read events, never change them.</>, <>He can use AI on titles he can’t place. That’s a switch, under Calendars.</>],
    demo: <><Row look="cool" name="Chemistry revision" end={<em className="demo-kind">Focused work</em>} /><Row look="dot" name="Call with Amira" end={<em className="demo-kind">Meeting</em>} i={1} /><Row look="dot" name="Lunch" end={<em className="demo-kind">Break</em>} i={2} /><Row look="dot" name="Climbing" end={<em className="demo-kind">Activity</em>} i={3} /></>,
  },
  {
    title: "He turns up on time", lead: "Before something starts, Bodi tells you and offers to get it ready.",
    points: [<>Pick how early the nudge comes, from <b>2 to 15 minutes</b>, or turn it off.</>, <>When planned work starts he <b>asks if you want to lock in</b>. Nothing is blocked until you say yes. He can also start by himself: that’s a switch, under Calendars.</>, <>Meetings, breaks and activities never lock you in.</>, <>This part needs Bodi for Chrome.</>],
    demo: <div className="demo-nudge"><p><b>Chemistry revision</b> is coming up in 5 min. Want me to set it up?</p><div><em>Set it up</em><span>Not now</span></div><Image src="/bodi/mood/mood-watch-256.webp" alt="" width={104} height={104} /></div>,
  },
  {
    title: "When the day slips", lead: "Missed a block? Bodi moves it to the next gap today and tells you.",
    points: [<><b>Undo</b> puts it straight back.</>, <>If today is full he <b>asks</b> before touching tomorrow.</>, <>If you did work on it, he asks if it’s finished.</>, <>Slipped three times? He offers to make it smaller, split it or let it go.</>],
    demo: <><Row at="10:00" look="dim" name="Write the launch post" note="Didn’t get done" /><Row at="15:30" look="lit" name="Write the launch post" note="Moved here" i={2} /><div className="demo-note" style={{ "--i": 3 } as React.CSSProperties}><span>Moved it to <b>15:30</b>.</span><em>Undo</em></div></>,
  },
  {
    title: "End the week properly", lead: "The weekly review shows what got done, what slipped, and a draft of next week.",
    points: [<>The draft runs Monday to Friday, with at most <b>four focused hours</b> a day.</>, <>Leave out anything you don’t want. Nothing is saved until you accept it.</>, <>You can see all this again under <b>How it works</b>.</>],
    demo: <div className="demo-week">{[["Mon", 3], ["Tue", 2], ["Wed", 3], ["Thu", 1], ["Fri", 2]].map(([d, n], i) => <div key={d} style={{ "--i": i } as React.CSSProperties}><span>{d}</span>{Array.from({ length: n as number }, (_, j) => <Lantern key={j} />)}</div>)}<p><Check {...ICON} />9 done, 2 to carry over</p></div>,
  },
];

export function Tour({ onClose, onCalendar, onAdd }: { onClose: () => void; /** Missing once a calendar is connected. */ onCalendar?: () => void; onAdd: () => void }) {
  const [at, setAt] = useState(0);
  const step = STEPS[at], last = at === STEPS.length - 1;
  return (
    <Dialog title="How the planner works" heading={false} className="tour" width={880} onClose={onClose}>
      <div className="tour-in" onKeyDown={(e) => { if (e.key === "ArrowRight" && !last) setAt(at + 1); if (e.key === "ArrowLeft" && at) setAt(at - 1); }}>
        <div className="tour-pic" key={`pic${at}`} aria-hidden="true">{step.demo}</div>
        <div className="tour-side">
          <div className="tour-text" key={at} aria-live="polite"><p className="tour-count">{at + 1} of {STEPS.length}</p><h2>{step.title}</h2><p>{step.lead}</p><ul>{step.points.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div className="tour-go">
            {last && onCalendar ? <Button variant="ghost" onClick={onAdd}>Add a task</Button> : at > 0 ? <Button variant="ghost" onClick={() => setAt(at - 1)}><ArrowLeft {...ICON} />Back</Button> : <Button variant="ghost" onClick={onClose}>Skip</Button>}
            <div className="tour-dots" role="group" aria-label="Steps">{STEPS.map((s, i) => <button key={s.title} type="button" aria-label={`${i + 1}. ${s.title}`} aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)} />)}</div>
            {!last ? <Button variant="primary" data-first onClick={() => setAt(at + 1)}>Next<ArrowRight {...ICON} /></Button>
              : onCalendar ? <Button variant="primary" onClick={onCalendar}><CalendarDays {...ICON} />Connect calendar</Button> : <Button variant="primary" onClick={onAdd}>Start planning</Button>}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
