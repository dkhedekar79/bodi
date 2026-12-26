// Asking Bodi to open a site he's keeping shut, and what he does while it's open. No chrome.* calls, so it can be unit tested.
// The website's AI decides when this browser is connected; the rules here are what's left when it can't.
import { relevance, tokens } from './focus.js';
import { hostOf, matchBlocklist, parseEntry } from './core.js';

const MIN = 60000;
export const PASS_TIMES = [2, 5, 10, 15];
export const PASS_MAX = 20;
/** After this many noes for one site he stops discussing it until the block ends. */
export const MAX_NOES = 2;
/** How long you get to leave a page that isn't what you asked for. */
export const GRACE_MS = 30000;

const BORED = /\b(bored|boring|scroll(ing)?|just (a|one|for a) (min|minute|sec|second|look|quick)|browse|browsing|chill|relax|nothing|fun|memes?|shorts|reels|for you|feed|because|please|pls|idk|dunno)\b/i;

/** What Bodi says without the AI. A named thing gets a short visit; boredom doesn't. */
export function localAnswer({ want, minutes, task, asked = false, strayed = 0 }) {
  const words = tokens(want), fits = relevance(want, { title: task }) > 0;
  if (!fits && (BORED.test(want) || (asked && words.length < 2))) return { answer: 'no', minutes: 0, line: 'That can wait. It’ll still be there after.' };
  if (!fits && words.length < 2) return { answer: 'question', minutes: 0, line: 'What exactly are you after in there?' };
  const most = Math.min(minutes, strayed ? 3 : fits ? 15 : 5);
  return most < minutes ? { answer: 'less', minutes: most, line: `${most} minutes should cover that.` } : { answer: 'yes', minutes, line: 'Fair enough. In, get it, out.' };
}

const ON_THE_WAY = /^\/?$|^\/(search|results|login|signin|accounts?|explore|home|feed)(\/|$)/i;
const CLIPS = /^\/(shorts|reels?|foryou)(\/|$)/i;
/** true: it's what you asked for, or on the way. false: it clearly isn't. null: ask the AI, and let it be if there's none. */
export function localFits({ want, task, title, url }) {
  let path = '';
  try { path = new URL(url).pathname; } catch { return true; }
  if (relevance(want, { title, url }) >= 0.34 || relevance(task, { title, url }) >= 0.34) return true;
  if (CLIPS.test(path)) return /\b(shorts?|reels?|clip)\b/i.test(want) ? null : false;
  return ON_THE_WAY.test(path) || !tokens(title).length ? true : null;
}

export const passFor = (passes, url) => (passes || []).find((p) => matchBlocklist(url, [p.entry])) || null;
/** Opens one site over the lock. Path entries like youtube.com/shorts open only that path. */
export function passRule(entry, id) {
  const e = parseEntry(entry);
  return { id, priority: 4, action: { type: 'allow' }, condition: { ...(e.path ? { urlFilter: `||${e.host}${e.path}` } : { requestDomains: [e.host] }), resourceTypes: ['main_frame'] } };
}
/** When Bodi next has to look at a pass: a minute before the end, the end, or when the time to leave a wrong page is up. */
export function nextLook(p, now) {
  return Math.max(now, Math.min(...[p.until, !p.warned && p.minutes >= 3 && p.until - MIN, p.leaveBy].filter(Boolean)));
}
/** Where "Open it" goes: the page you were after, as long as it's on that site. */
export const passUrl = (wanted, entry) => (matchBlocklist(wanted, [entry]) ? wanted : `https://${entry}`);
export const sameSite = (host, entry) => { const h = hostOf(`https://${host}`), e = parseEntry(entry)?.host; return h === e || h.endsWith('.' + e); };
