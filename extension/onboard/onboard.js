// Onboarding: meet Bodi, what you work on, your traps, how hard he pushes, check-ins, pin him, first block.
// Each answer is saved as you go, so closing the tab halfway loses nothing. Skip any time.
import { DEFAULT_SETTINGS, cleanList } from '../lib/core.js';
import { track } from '../lib/track.js';
import { icon } from '../shared/icons.js';
import { siteLink } from '../lib/site.js';

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const send = (m) => new Promise((r) => { try { chrome.runtime.sendMessage(m, (x) => r(chrome.runtime.lastError ? null : x)); } catch (e) { r(null); } });

const PRESETS = {
  Social: ['instagram.com', 'tiktok.com', 'x.com', 'facebook.com', 'snapchat.com', 'reddit.com', 'discord.com'],
  Video: ['youtube.com/shorts', 'netflix.com', 'twitch.tv', 'hulu.com', 'disneyplus.com'],
  Shopping: ['amazon.com', 'ebay.com', 'etsy.com', 'temu.com', 'shein.com'],
  News: ['cnn.com', 'bbc.com', 'nytimes.com', 'foxnews.com', 'theguardian.com'],
  Games: ['store.steampowered.com', 'roblox.com', 'poki.com', 'crazygames.com', 'miniclip.com'],
};
const WORK = [['own', 'My own company or product', 'Building, launching, selling'], ['job', 'A job', 'Docs, email, meetings, deep work'], ['school', 'School or uni', 'Essays, problem sets, revision'], ['mix', 'A bit of everything', 'Some of each, depending on the day']];
const WORK_NOTE = { school: "I'm a student. Most of my work is essays, problem sets and revision.", job: 'I work a desk job: docs, email and deep work.', own: "I'm building my own company or product, so nobody sets my deadlines but me.", mix: 'My work is a mix of study, a job and my own projects.' };

let step = 0;
const A = { work: '', presets: ['Social', 'Video'], extra: '', limit: 'lock', nudge: 'normal', companion: true, task: '', len: 25 };
let settings = { ...DEFAULT_SETTINGS };
let mod = null; // one promise, so two early callers don't race the manifest load
async function sprite(m, size) { try { if (!mod) mod = import(chrome.runtime.getURL('bodi/bodi.js')).then(async (x) => { await x.ready; return x; }); return (await mod).bodiHTML(m, { size }); } catch (e) { return ''; } }

async function save(patch) { settings = { ...settings, ...patch }; await store.set({ settings }); }

const STEPS = [
  { name: 'hello', moment: 'hello', render: () => `
      <h1>Hey. I'm Bodi.</h1>
      <p class="lead">I sit in the corner of your screen, set up your work before you start, and keep you on it until it's done.</p>
      <div class="ob-body"><div class="ob-pin"><span class="n">${icon('clock', 15)}</span><span>Takes about a minute. Five quick questions, then your first block.</span></div></div>`, next: 'Let\'s go' },
  { name: 'work', moment: 'setup', render: () => `
      <span class="ob-step">Step 1 of 5</span><h1>What do you mostly work on?</h1><p class="lead">So I know what "on task" looks like for you.</p>
      <div class="ob-body ob-opts" role="radiogroup">${WORK.map(([k, b, s]) => `<button class="opt" role="radio" data-work="${k}" aria-checked="${A.work === k}"><b>${b}</b><span>${s}</span></button>`).join('')}</div>`,
    bind: () => document.querySelectorAll('[data-work]').forEach((b) => b.addEventListener('click', () => { A.work = b.dataset.work; document.querySelectorAll('[data-work]').forEach((x) => x.setAttribute('aria-checked', String(x === b))); })),
    save: async () => { if (!A.work) return; const { memoryNotes = [] } = await store.get('memoryNotes'); const rest = memoryNotes.filter((n) => n.id !== 'ob-work'); await store.set({ memoryNotes: [{ id: 'ob-work', text: WORK_NOTE[A.work], at: Date.now() }, ...rest] }); } },
  { name: 'traps', moment: 'push-video', render: () => `
      <span class="ob-step">Step 2 of 5</span><h1>Where does your time go?</h1><p class="lead">Pick your traps. During a block I keep you off them. Outside a block, nothing changes.</p>
      <div class="ob-body"><div class="ob-chips">${Object.keys(PRESETS).map((k) => `<button class="chip" data-p="${k}" aria-pressed="${A.presets.includes(k)}">${k}</button>`).join('')}</div>
      <input class="field" id="extra" placeholder="Anything else? e.g. espn.com, chess.com" value="${esc(A.extra)}" style="margin-top:8px"></div>`,
    bind: () => { document.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.p; A.presets = A.presets.includes(k) ? A.presets.filter((x) => x !== k) : [...A.presets, k]; b.setAttribute('aria-pressed', String(A.presets.includes(k))); })); $('extra').addEventListener('input', () => (A.extra = $('extra').value)); },
    save: () => save({ blocklist: cleanList([...DEFAULT_SETTINGS.blocklist, ...A.presets.flatMap((k) => PRESETS[k]), ...A.extra.split(/[,\s]+/)]) }) },
  { name: 'mode', moment: 'redirect', render: () => `
      <span class="ob-step">Step 3 of 5</span><h1>When you drift, how far may I go?</h1><p class="lead">I start with a nudge and only get firmer if you keep drifting. It resets with every block.</p>
      <div class="ob-body ladder" role="radiogroup">${[['nudge', 'Only nudge', 'I tell you. You decide.', 'nudge'], ['redirect', 'Up to closing it', 'Second drift: I close the tab and take you back.', 'redirect'], ['lock', 'Up to locking', 'Third drift: those sites lock until the block ends.', 'lock']].map(([k, b, s, m]) => `<button class="opt" role="radio" data-limit="${k}" aria-checked="${A.limit === k}"><span class="pic" data-pic="${m}"></span><b>${b}</b><span>${s}</span></button>`).join('')}</div>`,
    bind: async () => { for (const el of document.querySelectorAll('[data-pic]')) el.innerHTML = await sprite(el.dataset.pic, 72); document.querySelectorAll('[data-limit]').forEach((b) => b.addEventListener('click', () => { A.limit = b.dataset.limit; document.querySelectorAll('[data-limit]').forEach((x) => x.setAttribute('aria-checked', String(x === b))); })); },
    save: () => save({ limit: A.limit }) },
  { name: 'checkins', moment: 'speaking', render: () => `
      <span class="ob-step">Step 4 of 5</span><h1>How often should I check in?</h1><p class="lead">When nothing's running, I'll ask what you're up to now and then. I never interrupt real work.</p>
      <div class="ob-body ob-opts" role="radiogroup">${[['off', 'Never', 'Only when you ask'], ['gentle', 'Gently', 'About every 90 minutes'], ['normal', 'Normally', 'About every 45 minutes'], ['pushy', 'A lot', 'About every 20 minutes']].map(([k, b, s]) => `<button class="opt" role="radio" data-nudge="${k}" aria-checked="${A.nudge === k}"><b>${b}</b><span>${s}</span></button>`).join('')}</div>
      <label class="toggle" style="margin-top:18px"><span><b>Show me on every page</b><small>A small Bodi in the corner. Drag him anywhere, hover for today's numbers.</small></span><input type="checkbox" id="comp" ${A.companion ? 'checked' : ''}></label>`,
    bind: () => { document.querySelectorAll('[data-nudge]').forEach((b) => b.addEventListener('click', () => { A.nudge = b.dataset.nudge; document.querySelectorAll('[data-nudge]').forEach((x) => x.setAttribute('aria-checked', String(x === b))); })); $('comp').addEventListener('change', () => (A.companion = $('comp').checked)); },
    save: () => save({ nudgeLevel: A.nudge, companion: A.companion }) },
  { name: 'pin', moment: 'tab-groups', render: (key) => `
      <span class="ob-step">Step 5 of 5</span><h1>Keep me one click away.</h1><p class="lead">Two things and you're set.</p>
      <div class="ob-body">
        <div class="ob-pin"><span class="n">1</span><span>Click the puzzle piece in Chrome's toolbar and pin <b>Bodi</b>. The badge shows minutes left in a block.</span></div>
        <div class="ob-pin"><span class="n">2</span><span>Talk to me from any page with ${key ? `<kbd>${esc(key)}</kbd>` : 'the shortcut you set at chrome://extensions/shortcuts'}. Ask me to set something up, or just say you're stuck.</span></div>
        <div class="ob-pin"><span class="n" style="background:var(--well);color:var(--ink2)">${icon('google', 15)}</span><span>Optional: <button class="btn sm" id="g">Connect Google</button> so I can make and format your docs. I only see files I create.</span></div>
      </div>`,
    bind: () => $('g').addEventListener('click', async () => { try { const g = await import('../lib/google.js'); await g.getToken(true); $('g').textContent = 'Connected'; $('g').disabled = true; track('google_connected'); } catch (e) { $('g').textContent = "Couldn't connect. Try later in Settings."; } }) },
  { name: 'first', moment: 'block-running', render: () => `
      <h1>Let's do one now.</h1><p class="lead">What's one thing you've been putting off? Give it 25 minutes. I'll be right here.</p>
      <div class="ob-body"><input class="field" id="task" style="height:54px;font-size:17px" maxlength="60" placeholder="e.g. the first draft of the launch post" value="${esc(A.task)}">
      <div class="seg" role="radiogroup" style="justify-self:start">${[25, 45, 90].map((n) => `<button role="radio" data-len="${n}" aria-checked="${A.len === n}">${n} min</button>`).join('')}</div></div>`,
    bind: () => { $('task').focus(); $('task').addEventListener('input', () => (A.task = $('task').value)); $('task').addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); }); document.querySelectorAll('[data-len]').forEach((b) => b.addEventListener('click', () => { A.len = +b.dataset.len; document.querySelectorAll('[data-len]').forEach((x) => x.setAttribute('aria-checked', String(x === b))); })); },
    next: 'Lock in', last: true },
];

async function paint() {
  const s = STEPS[step];
  const key = await chrome.commands.getAll().then((c) => (c.find((x) => x.name === 'open-chat') || {}).shortcut || '').catch(() => '');
  $('dots').innerHTML = STEPS.map((_, i) => `<i class="${i === step ? 'on' : i < step ? 'done' : ''}"></i>`).join('');
  const card = $('card');
  card.classList.add('swap'); void card.offsetWidth; card.classList.remove('swap');
  card.innerHTML = `<div class="ob-bodi" id="pic"></div>${s.render(key)}
    <div class="ob-nav">${step ? `<button class="btn ghost" id="back">${icon('back', 15)}Back</button>` : ''}<span class="sp"></span>
    ${s.last ? '<button class="btn" id="later">I\'ll start later</button>' : ''}<button class="btn pri lg" id="next">${s.last ? icon('play', 16) : ''}${s.next || 'Next'}${s.last ? '' : icon('arrow', 16)}</button></div>`;
  sprite(s.moment, 104).then((h) => { if ($('pic')) $('pic').innerHTML = h; });
  if (s.bind) await s.bind();
  if ($('back')) $('back').addEventListener('click', () => { step--; paint(); });
  if ($('later')) $('later').addEventListener('click', () => finish(false));
  $('next').addEventListener('click', async () => {
    if (s.save) await s.save();
    track('onboarding_step', { step, name: s.name });
    if (s.last) return finish(true);
    step++; await store.set({ onboardStep: step }); paint();
  });
}

async function finish(start) {
  await store.set({ onboarded: true, onboardStep: 0 });
  track('onboarding_step', { step: STEPS.length, name: start ? 'first_block' : 'later' });
  const { welcomeTab } = await store.get('welcomeTab');
  if (welcomeTab) { chrome.tabs.remove(welcomeTab).catch(() => {}); store.remove('welcomeTab'); }
  if (start) {
    let windowId; try { windowId = (await chrome.windows.getCurrent()).id; } catch (e) {}
    await send({ type: 'start', task: A.task.trim(), length: A.len, windowId });
  }
  // On to the website: connect this browser first, or straight to work.
  const { pairing } = await store.get('pairing');
  location.href = await siteLink(!pairing ? 'connect' : start ? 'focus' : 'home');
}

$('skip').addEventListener('click', () => finish(false));
(async () => {
  sprite('logo', 34).then((h) => ($('logo').innerHTML = h));
  const d = await store.get(['settings', 'onboardStep']);
  settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
  A.mode = settings.mode || 'redirect'; A.nudge = settings.nudgeLevel || 'normal'; A.companion = settings.companion !== false;
  step = Math.min(STEPS.length - 1, d.onboardStep || 0);
  paint();
})();
