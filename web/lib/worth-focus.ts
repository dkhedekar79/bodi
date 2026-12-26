// Is this something to lock in for? Home and the planner hang a lantern only on those. Words alone, no AI: it runs in the browser.
import type { Event } from "./home";

/** Making, fixing, thinking or studying. These win over everything below: "Fix the calls page" is work. */
const WORK = /\b(work(ing)? on|fix(ing)?|build(ing)?|cod(e|ing)|debug(ging)?|refactor|ship(ping)?|launch|deploy|design(ing)?|writ(e|ing)|draft(s|ing)?|edit(ing)?|outlin(e|ing)|review(ing)?|research(ing)?|analy[sz]e|plan(ning)?|prep(are|aring)?|finish(ing)?|stud(y|ying)|revis(e|ion|ing)|learn(ing)?|practi[sc]e|read(ing)?|solve|compare|updat(e|ing)|creat(e|ing)|record(ing)?|test(ing)?|essays?|reports?|slides|deck|proposal|spec|notes|home ?work|course ?work|assignments?|past papers?|problem sets?|projects?|code ?base|bugs?|api|app|page|website|docs?|chapters?|thesis|dissertation|deep work|focus)\b/i;
const BREAK = /\b(breaks?|lunch|dinner|breakfast|brunch|nap|sleep|a rest|coffee|a walk|walk the|chill|relax|snack|bed ?time)\b/i;
const ACTIVITY = /\b(gym|work ?out|football|soccer|basketball|rugby|tennis|cricket|hockey|netball|swim(ming)?|climbing|running|a run|yoga|karate|judo|scouts|party|birthday|dentist|doctor|gp|haircut|barber|flights?|train to|commute|church|mosque|temple|movie|cinema|holiday|vacation|appointment)\b/i;
const MEETING = /\b(meetings?|stand ?up|1:1|one on one|catch ?up|webinar|call (with|mum|mom|dad)|zoom)\b/i;
const ERRAND = /^(buy|pick up|drop off|ring|phone|call|pay|water the|feed the|cook|hoover|tidy|book (a|an|the|my)|return (a|the|my)|take out|go to the|text (mum|mom|dad|back))\b|\b(groceries|shopping|laundry|washing|dishes|hoovering|chores|errands?|parcel|prescription|pharmacy|post office|supermarket|bins?|clean (the|my))\b/i;

/** A task counts unless its words clearly say errand, meeting, break or outing. */
export const isFocusTask = (title: string) => WORK.test(title) || ![BREAK, ACTIVITY, MEETING, ERRAND].some((r) => r.test(title));
/** A calendar event counts only when Bodi, or its owner, has called it focused work. */
export const isFocusEvent = (e: Pick<Event, "kind">) => e.kind === "work";
