// Pure logic for Bodi. No chrome.* calls in here, so it can be unit tested in Node.

export const DEFAULT_BLOCKLIST = [
  'youtube.com/shorts',
  'tiktok.com',
  'instagram.com',
  'reddit.com',
  'x.com',
  'netflix.com',
];

export const DEFAULT_SETTINGS = {
  limit: 'lock', // how far Bodi may go when you drift: 'nudge' | 'redirect' | 'lock' (see stepFor in focus.js)
  lingerSeconds: 45, // still on the page this long after a nudge: Bodi closes it
  blocklist: DEFAULT_BLOCKLIST,
  redirectSeconds: 5, // how long the bubble waits before Redirect closes the tab
  checkinMinutes: 25, // off-task minutes (outside a block) before Bodi offers a block
  snoozeMinutes: 2,
  breakMinutes: 5,
  nudgeLevel: 'normal', // how often Bodi speaks up on his own when nothing is due: off, gentle, normal, pushy
  companion: true, // the floating Bodi on every page
  redirectClosesAll: true, // Redirect closes every distraction in the window, not just the one you opened
  chatActivity: true, // lets Bodi's chat know which sites you've spent time on today (site names only)
  shareUsage: true, // anonymous usage events. Never URLs or page text. Switch off in Settings.
  aiEnabled: false, // off until the user turns it on: it sends page text to Bodi's server
  allowlist: null, // null = use DEFAULT_ALLOWLIST
};

export const LENGTHS = [25, 45, 90];

const SITE_NAMES = {
  'youtube.com': 'YouTube',
  'tiktok.com': 'TikTok',
  'instagram.com': 'Instagram',
  'reddit.com': 'Reddit',
  'x.com': 'X',
  'twitter.com': 'X',
  'netflix.com': 'Netflix',
  'facebook.com': 'Facebook',
  'twitch.tv': 'Twitch',
};

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

// "youtube.com/shorts" -> {host:'youtube.com', path:'/shorts'}
export function parseEntry(raw) {
  let s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '');
  const i = s.indexOf('/');
  const host = i === -1 ? s : s.slice(0, i);
  let path = i === -1 ? '' : s.slice(i).replace(/\/+$/, '');
  if (!host || !/^[a-z0-9.-]+$/.test(host)) return null;
  return { host, path };
}

export function cleanList(list) {
  const seen = new Set();
  const out = [];
  for (const raw of list || []) {
    const e = parseEntry(raw);
    if (!e) continue;
    const key = e.host + e.path;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

// Returns the blocklist entry that matches this URL, or null.
export function matchBlocklist(url, list) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  const path = u.pathname.toLowerCase();
  for (const raw of list || []) {
    const e = parseEntry(raw);
    if (!e) continue;
    if (host !== e.host && !host.endsWith('.' + e.host)) continue;
    if (e.path && !(path === e.path || path.startsWith(e.path + '/'))) continue;
    return e.host + e.path;
  }
  return null;
}

export function siteName(url) {
  const host = hostOf(url);
  for (const k of Object.keys(SITE_NAMES)) {
    if (host === k || host.endsWith('.' + k)) return SITE_NAMES[k];
  }
  const base = host.split('.').slice(-2, -1)[0] || host || 'that site';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

const plural = (n) => (n === 1 ? 'minute' : 'minutes');

// Bodi's drift lines. `on` is "on the intro" or "" when there's no task name.
// Every nudge says how long is left.
const DRIFT_LINES = [
  ({ site, min, on }) => `That's ${site}. ${min} ${plural(min)} left${on}.`,
  ({ min }) => `Nice try. ${min} ${plural(min)} to go.`,
  ({ site, min }) => `${site}? Really? ${min} ${plural(min)} left.`,
  ({ min, task }) => `${min} ${plural(min)} left. ${task || 'Your work'} is waiting.`,
  ({ min }) => `That tab can wait ${min} more ${plural(min)}.`,
  ({ site, min }) => `${site} will still be there in ${min} ${plural(min)}.`,
];

// On a stopwatch there is nothing left to count, so these leave the minutes out.
const OPEN_LINES = [
  ({ site }) => `${site}? Come on. Your work is still open.`,
  ({ site, on }) => `Nope. ${site} can wait. Back to it${on}.`,
  ({ site }) => `${site}? Really? The clock's still running.`,
  ({ task }) => `${task || 'Your work'} is waiting.`,
];

export function pickDriftLine({ site, minLeft, task }, rnd = Math.random) {
  if (minLeft == null) return OPEN_LINES[Math.floor(rnd() * OPEN_LINES.length)]({ site, task, on: task ? ` on ${task}` : '' });
  const min = Math.max(1, Math.round(minLeft));
  const on = task ? ` on ${task}` : '';
  const fn = DRIFT_LINES[Math.floor(rnd() * DRIFT_LINES.length)];
  return fn({ site, min, on, task });
}
export const DRIFT_LINE_COUNT = DRIFT_LINES.length;

export const LINES = {
  half: "Halfway. Take 5, I'll call you back.",
  done: 'Block done. Proud of you.',
  back: 'Back to it. I\'m here.',
  checkin: (min) => `You've been off task for ${min} minutes. Quick 20-minute block?`,
  closing: ({ site, minLeft }) => `That's ${site}. Closing it and taking you back.${minLeft == null ? '' : ` ${Math.max(1, Math.round(minLeft))} ${plural(Math.max(1, Math.round(minLeft)))} left.`}`,
  idle: 'Got your back.',
};

export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Days in a row with at least one finished block. Today may still be empty; the streak
// then counts back from yesterday so it doesn't read 0 first thing in the morning.
export function streak(days, now = Date.now()) {
  const set = new Set(days || []);
  const step = (ts, back) => { const d = new Date(ts); d.setDate(d.getDate() - back); return dayKey(d.getTime()); };
  let start = set.has(dayKey(now)) ? 0 : 1;
  if (!set.has(step(now, start))) return 0;
  let n = 0;
  while (set.has(step(now, start + n))) n++;
  return n;
}

export function minLeft(block, now = Date.now()) {
  if (!block) return 0;
  const ms = block.paused ? block.remainingMs : block.endsAt - now;
  return Math.max(0, Math.ceil(ms / 60000));
}

/** Milliseconds a block has run for, pauses left out. `endsAt` moves with every pause, so this is time really run. */
export function ranMs(block, now = Date.now()) {
  if (!block) return 0;
  return Math.max(0, block.length * 60000 - Math.max(0, block.paused ? block.remainingMs || 0 : block.endsAt - now));
}
/** "12 minutes left", or "12 minutes in" on a stopwatch, which has no end to count to. */
export const timeWord = (block, now = Date.now()) => {
  const n = block.stopwatch ? msToMin(ranMs(block, now)) : minLeft(block, now);
  return `${n} ${plural(n)} ${block.stopwatch ? 'in' : 'left'}`;
};

export function msToMin(ms) { return Math.round((ms || 0) / 60000); }

/** Share of measured focus time (ms per kind) that was real work, 0 to 100. null before the first minute. */
export function focusQuality(focus) {
  const total = ['working', 'distracted', 'idle', 'away'].reduce((n, k) => n + ((focus && focus[k]) || 0), 0);
  return total >= 60000 ? Math.round((100 * (focus.working || 0)) / total) : null;
}

export function emptyDay() { return { locked: 0, off: 0, blocks: 0, finished: 0, drifts: 0, longest: 0 }; }

// ---------- smart drift (Task 3) ----------

// Pages Bodi never needs to ask about. The work tab's own site is always allowed too.
export const DEFAULT_ALLOWLIST = [
  'docs.google.com', 'sheets.google.com', 'slides.google.com', 'drive.google.com', 'classroom.google.com',
  'scholar.google.com', 'google.com/search', 'bing.com', 'duckduckgo.com',
  'notion.so', 'instructure.com', 'blackboard.com',
];

export function urlKey(url) {
  try { const u = new URL(url); u.hash = ''; return u.href; } catch { return String(url || ''); }
}

export function isAllowlisted(url, workUrl, allowlist) {
  const host = hostOf(url);
  if (!host) return true;
  const work = hostOf(workUrl || '');
  if (work && (host === work || host.endsWith('.' + work))) return true;
  if (/^canvas\./.test(host)) return true; // canvas.myuni.edu and friends
  return !!matchBlocklist(url, allowlist);
}

// Pages whose text we never send anywhere, even when the AI check is on.
const NEVER_SEND = ['mail.google.com', 'accounts.google.com', 'outlook.live.com', 'outlook.office.com', 'web.whatsapp.com', 'web.telegram.org', 'messenger.com'];
export function neverSend(url) {
  const host = hostOf(url);
  if (!host) return true;
  return NEVER_SEND.some((h) => host === h || host.endsWith('.' + h)) || /bank/.test(host)
    || ['mail', 'finance'].includes(hostCategory(host) || hostGuess(host));
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export function aiDriftLine({ why, minLeft, task }) {
  const min = Math.max(1, Math.round(minLeft));
  const reason = cap(String(why || '').replace(/[.!?\s]+$/, '')) || 'Not sure that helps';
  if (minLeft == null) return `${reason}.${task ? ` Back to ${task}.` : ''}`;
  return `${reason}. ${min} ${plural(min)} left${task ? ` on ${task}` : ''}.`;
}


// ---------- essay setup recipe (Task 5) ----------

// Source links, one per line (or separated by spaces/commas). Bare domains get https://.
export function parseSources(text, max = 8) {
  const out = [];
  for (const raw of String(text || '').split(/[\s,]+/)) {
    let s = raw.trim().replace(/^[(\[<"']+/, '').replace(/[)\]>.,;"']+$/, '');
    if (!s) continue;
    if (!/^https?:\/\//i.test(s)) { if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$|\?)/i.test(s)) continue; s = 'https://' + s; }
    try {
      const u = new URL(s);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      if (!out.includes(u.href)) out.push(u.href);
    } catch { /* not a link */ }
    if (out.length >= max) break;
  }
  return out;
}

// "Discuss the causes of inflation in the 2020s. 1200 words." -> "Discuss the causes of inflation in the 2020s"
export function deriveTask(prompt, max = 48) {
  const first = String(prompt || '').trim().split(/\n|(?<=[.?!])\s/)[0].replace(/^[#*\-\d.)\s]+/, '').replace(/[.?!:]+$/, '').trim();
  if (!first) return 'my essay';
  return first.length <= max ? first : first.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

export function outlineToText(o, task) {
  if (!o) return '';
  const lines = [];
  if (task) lines.push(task, '');
  lines.push(`Working thesis: ${o.thesis}`, '');
  (o.sections || []).forEach((s, i) => {
    lines.push(`${i + 1}. ${s.heading}`);
    (s.points || []).forEach((p) => lines.push(`   - ${p}`));
    lines.push('');
  });
  if (o.first_step) lines.push(`First step: ${o.first_step}`);
  return lines.join('\n').trim() + '\n';
}

// Tab group titles are tiny, so cut at a word boundary: "Discuss the main causes of…"
export function shortTitle(s, n = 30) {
  const t = String(s || '').trim();
  if (t.length <= n) return t;
  return t.slice(0, n).replace(/\s+\S*$/, '').replace(/[\s,;:.-]+$/, '') + '…';
}

// ---------- anonymous usage tracking (PostHog) ----------

// Coarse category only. The address itself is never sent.
const CATS = [
  ['video', 'youtube.com youtu.be netflix.com twitch.tv vimeo.com tiktok.com disneyplus.com hulu.com primevideo.com max.com hbomax.com crunchyroll.com dailymotion.com bilibili.com kick.com iplayer.bbc.co.uk'],
  ['social', 'instagram.com facebook.com x.com twitter.com reddit.com snapchat.com discord.com threads.net linkedin.com pinterest.com tumblr.com bsky.app whatsapp.com messenger.com telegram.org quora.com bereal.com'],
  ['news', 'bbc.com bbc.co.uk cnn.com nytimes.com theguardian.com washingtonpost.com reuters.com news.google.com foxnews.com bloomberg.com apnews.com independent.co.uk telegraph.co.uk dailymail.co.uk sky.com npr.org wsj.com ft.com economist.com'],
  ['shopping', 'amazon.com amazon.co.uk ebay.com etsy.com aliexpress.com temu.com shein.com walmart.com target.com asos.com argos.co.uk depop.com vinted.co.uk vinted.com zara.com nike.com shopify.com'],
  ['games', 'roblox.com steampowered.com store.steampowered.com epicgames.com itch.io miniclip.com poki.com crazygames.com chess.com lichess.org geoguessr.com wordle.com minecraft.net xbox.com playstation.com ign.com'],
  ['music', 'spotify.com open.spotify.com music.apple.com soundcloud.com bandcamp.com deezer.com music.youtube.com genius.com last.fm'],
  ['ai', 'chatgpt.com chat.openai.com openai.com claude.ai anthropic.com gemini.google.com perplexity.ai copilot.microsoft.com poe.com character.ai grok.com notebooklm.google.com'],
  ['search', 'google.com bing.com duckduckgo.com search.brave.com ecosia.org yahoo.com'],
  ['mail', 'mail.google.com outlook.live.com outlook.office.com outlook.office365.com mail.yahoo.com proton.me mail.proton.me icloud.com'],
  ['dev', 'github.com gitlab.com stackoverflow.com stackexchange.com replit.com codepen.io codesandbox.io developer.mozilla.org npmjs.com vercel.com netlify.com cloudflare.com leetcode.com hackerrank.com w3schools.com geeksforgeeks.org'],
  ['learning', 'wikipedia.org khanacademy.org coursera.org edx.org udemy.com quizlet.com brilliant.org duolingo.com ankiweb.net scholar.google.com jstor.org britannica.com wolframalpha.com desmos.com symbolab.com mathsgenie.co.uk physicsandmathstutor.com bbc.co.uk/bitesize senecalearning.com seneca.com drfrostmaths.com sparxmaths.uk sparx-learning.com kerboodle.com gcsepod.com memrise.com ted.com mit.edu'],
  ['work', 'docs.google.com drive.google.com sheets.google.com slides.google.com calendar.google.com meet.google.com classroom.google.com notion.so notion.site office.com microsoft365.com onedrive.live.com sharepoint.com teams.microsoft.com zoom.us slack.com trello.com asana.com figma.com canva.com miro.com airtable.com dropbox.com overleaf.com evernote.com obsidian.md linear.app clickup.com monday.com canvas.instructure.com blackboard.com moodle.org turnitin.com'],
  ['finance', 'paypal.com stripe.com wise.com revolut.com monzo.com coinbase.com binance.com robinhood.com tradingview.com chase.com barclays.co.uk hsbc.co.uk lloydsbank.com natwest.com'],
];
const CAT_HOSTS = CATS.map(([c, list]) => [c, list.split(' ').filter((x) => !x.includes('/'))]);

// Coarse category only. The address itself is never sent. Falls back on clues in the name (school sites, courses,
// "mail.", "news.") so a long tail of sites doesn't all land in "other".
export function siteCategory(url, page) {
  const h = hostOf(url);
  if (!h) return 'other';
  const known = hostCategory(h);
  if (known) return known;
  const fromPage = page ? categoryFromPage(page) : 'other';
  if (fromPage !== 'other') return fromPage;
  return hostGuess(h);
}
function hostCategory(h) {
  const is = (x) => h === x || h.endsWith('.' + x);
  // Most specific match first: a longer listed host beats a shorter one (music.youtube.com is music, not video).
  let best = null;
  for (const [c, hosts] of CAT_HOSTS) for (const x of hosts) if (is(x) && (!best || x.length > best[1])) best = [c, x.length];
  return best ? best[0] : '';
}
function hostGuess(h) {
  if (/(^|\.)(edu|ac\.[a-z]{2}|sch\.uk|school|k12\.[a-z]{2}\.us)$/.test(h) || /\.edu\.[a-z]{2}$/.test(h) || /(^|[.-])(school|academy|college|university|uni|learn|learning|course|courses|revision|tutor|study|classroom|lms|moodle|canvas)([.-]|$)/.test(h)) return 'learning';
  if (/\.gov(\.[a-z]{2})?$/.test(h) || /(^|\.)(nhs\.uk|ucas\.com)$/.test(h)) return 'learning';
  if (/^(mail|webmail|inbox)\./.test(h)) return 'mail';
  if (/^news\./.test(h) || /(^|[.-])news([.-]|$)/.test(h)) return 'news';
  if (/(^|[.-])(shop|store|buy|deals|mall)([.-]|$)/.test(h)) return 'shopping';
  if (/(^|[.-])(game|games|gaming|play)([.-]|$)/.test(h)) return 'games';
  if (/(^|[.-])(docs|wiki|api|developer|developers|dev|git)([.-]|$)/.test(h)) return 'dev';
  if (/(^|[.-])(bank|banking|pay|finance|invest)([.-]|$)/.test(h)) return 'finance';
  if (/(^|[.-])(tv|video|videos|stream|watch|movies|film|anime)([.-]|$)/.test(h)) return 'video';
  if (/(^|[.-])(music|radio|podcast|podcasts)([.-]|$)/.test(h)) return 'music';
  return 'other';
}

// What the page says about itself (title, description, keywords, headline, og:type) decides the category when the
// site name alone doesn't. Words are weighted: a title match counts double. It all happens on this device, and only
// the resulting category word is kept. Nothing about the page is stored or sent.
const PAGE_WORDS = {
  video: 'video videos watch watching stream streaming episode episodes trailer movie movies film series show shows clip clips livestream live anime season subscribe channel',
  social: 'social feed followers following follow friends community communities forum thread threads post posts timeline profile messages chat dm trending meme memes',
  news: 'news breaking headlines headline reporter journalism newspaper politics election latest editorial opinion report reports',
  shopping: 'shop shopping buy cart basket checkout price prices sale sales deal deals order orders delivery product products discount store fashion clothing shoes free shipping add to bag wishlist',
  games: 'game games gaming play player multiplayer esports walkthrough gameplay console arcade puzzle level levels leaderboard',
  music: 'music song songs album albums artist artists lyrics playlist playlists podcast podcasts listen radio band concert',
  ai: 'ai chatbot assistant llm gpt prompt prompts generative model models copilot',
  dev: 'code coding developer developers programming software api sdk github repository open source documentation framework javascript python typescript compiler debugging algorithm tutorial stack',
  learning: 'learn learning study studying revision revise lesson lessons course courses lecture lectures exam exams quiz quizzes homework textbook tutorial tutorials education educational school university college student students teacher academic research journal paper papers encyclopedia dictionary syllabus gcse a-level flashcards',
  work: 'docs document spreadsheet slides presentation project projects tasks task board calendar meeting meetings workspace collaborate collaboration team invoice dashboard crm notes wiki planner',
  mail: 'inbox email mail compose sent drafts',
  finance: 'bank banking account balance payment payments invest investing stocks stock crypto trading loan mortgage credit savings tax budget wallet',
  search: 'search results web search',
};
const PAGE_RE = Object.entries(PAGE_WORDS).map(([c, w]) => [c, new RegExp('(?:^|[^a-z0-9])(' + [...new Set(w.split(' '))].join('|') + ')(?=$|[^a-z0-9])', 'g')]);
const OG_TYPES = [[/^video|^movie|^tv_show/, 'video'], [/^music|^song|^album|^playlist/, 'music'], [/^product|^og:product/, 'shopping']];
export function categoryFromPage(page) {
  const g = (k, n) => String((page && page[k]) || '').toLowerCase().slice(0, n);
  const og = g('ogType', 40);
  for (const [re, c] of OG_TYPES) if (re.test(og)) return c;
  const strong = `${g('title', 160)} ${g('siteName', 60)}`;
  const weak = `${g('desc', 400)} ${g('keywords', 300)} ${g('h1', 160)}`;
  let best = ['other', 0];
  for (const [c, re] of PAGE_RE) {
    const n = (strong.match(re) || []).length * 2 + (weak.match(re) || []).length;
    if (n > best[1]) best = [c, n];
  }
  return best[1] >= 3 ? best[0] : 'other';
}

// Every event Bodi may send, and the only properties each may carry. Anything else is dropped.
// Values must be numbers, booleans or short plain words. A value that could be a URL or page text is dropped.
export const TRACK_EVENTS = {
  install: [],
  onboarding_step: ['step', 'name'],
  google_connected: [],
  lock_in_start: ['length'],
  block_complete: ['length', 'minutes_off'],
  block_abandon: ['minutes_done', 'length'],
  drift_detected: ['source', 'category'],
  nudge_shown: ['kind', 'mode'],
  nudge_action: ['action', 'seconds'],
  redirect: ['seconds'],
  lock: [],
  unlock_early: [],
  action_run: ['tool', 'success'],
  undo: ['action'],
  setup_run: ['recipe', 'success', 'error'],
  chat_open: [],
  chat_sent: ['local', 'deep', 'command'],
  scheduled_start: ['length'],
  recap_view: ['completed'],
  share_card: [],
  memory_edit: ['action'],
  ai_call: ['endpoint', 'model', 'input_tokens', 'output_tokens', 'cost_usd'],
};
const SAFE_WORD = /^[A-Za-z0-9_\- ]{1,40}$/; // no dots, slashes or colons: so no URLs, paths or sentences of page text

export function cleanTrack(event, props) {
  const allowed = TRACK_EVENTS[event];
  if (!allowed) return null;
  const out = {};
  for (const k of allowed) {
    const v = (props || {})[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v * 1e6) / 1e6;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && SAFE_WORD.test(v)) out[k] = v;
  }
  return out;
}

// ---------- activity: what you've been doing, kept on this device ----------
// Only site names and minutes. Never page addresses, titles or content. Used for stats, and (if allowed) as chat context.
export function addActivity(activity, day, host, cat, ms, task) {
  const d = activity[day] || (activity[day] = { sites: {}, tasks: {} });
  const e = d.sites[host] || (d.sites[host] = { ms: 0, cat: cat || 'other' });
  if (e.cat === 'other' && cat && cat !== 'other') e.cat = cat; // learned later from the page
  e.ms += ms;
  if (task) d.tasks[task] = (d.tasks[task] || 0) + ms;
  const names = Object.keys(d.sites);
  if (names.length > 150) { // keep the busiest 100
    names.sort((a, b) => d.sites[b].ms - d.sites[a].ms).slice(100).forEach((n) => delete d.sites[n]);
  }
}

export function topSites(day, n = 5) {
  if (!day) return [];
  return Object.entries(day.sites).map(([host, v]) => ({ host, ms: v.ms, cat: v.cat })).sort((a, b) => b.ms - a.ms).slice(0, n);
}

// One short line for the chat model: "Today: docs.google.com 42m, youtube.com 12m. Now on youtube.com (video) for 6m."
export function activitySummary(day, track, now = Date.now()) {
  const top = topSites(day, 5).filter((s) => s.ms >= 60000);
  const parts = [];
  if (top.length) parts.push('Today: ' + top.map((s) => `${s.host} ${Math.round(s.ms / 60000)}m`).join(', ') + '.');
  if (track && track.host) parts.push(`Now on ${track.host}${track.cat && track.cat !== 'other' ? ` (${track.cat})` : ''} for ${Math.max(1, Math.round((now - (track.tabSince || now)) / 60000))}m.`);
  return parts.join(' ').slice(0, 300);
}
