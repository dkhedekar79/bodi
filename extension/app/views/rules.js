// Rules: how hard Bodi pushes, what he keeps you off, and blocks that start by themselves.
import { $, S, esc, saveSettings, toast, pro, PRO_CHIP, proLock } from '../state.js';
import { DEFAULT_SETTINGS, DEFAULT_ALLOWLIST, cleanList } from '../../lib/core.js';
import { pushLimit } from '../../lib/focus.js';
import { icon } from '../../shared/icons.js';

export const PRESETS = {
  Social: ['instagram.com', 'tiktok.com', 'x.com', 'facebook.com', 'snapchat.com', 'reddit.com', 'discord.com'],
  Video: ['youtube.com/shorts', 'netflix.com', 'twitch.tv', 'hulu.com', 'disneyplus.com'],
  Shopping: ['amazon.com', 'ebay.com', 'etsy.com', 'temu.com', 'shein.com'],
  News: ['cnn.com', 'bbc.com', 'nytimes.com', 'foxnews.com', 'theguardian.com'],
  Games: ['store.steampowered.com', 'roblox.com', 'poki.com', 'crazygames.com', 'miniclip.com'],
};
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_FULL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let tab = 'drift', draft = { days: [1, 2, 3, 4, 5], time: '09:00', length: 45, task: '' };
const newId = () => Math.random().toString(36).slice(2, 10);
const saved = () => toast('Saved.');

export async function render(root, params) {
  if (params.get('tab')) tab = params.get('tab');
  root.innerHTML = `
  <header class="vh"><div><h1>What happens when you drift</h1><p>How firm I get, the sites I keep you off, and blocks that start by themselves.</p></div></header>
  <div class="tabs" role="tablist">${[['drift', 'When you drift'], ['lists', 'Sites'], ['schedule', 'Scheduled blocks']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`).join('')}</div>
  <div id="r-body"></div>`;
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; root.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b))); paint(); }));
  paint();
}

function paint() { ({ drift, lists, schedule })[tab](); }

function drift() {
  const s = S.settings;
  const isPro = pro();
  const limit = isPro ? pushLimit(s) : 'nudge'; // Free nudges; the saved choice comes back with Pro
  const proStep = (v) => !isPro && v !== 'nudge';
  $('r-body').innerHTML = `<div class="grid g-main"><div class="card">
    <h2 class="card-t">How far may I go?</h2>
    <p class="hint" style="margin-bottom:16px">I start soft and get firmer only if you keep drifting. The count starts again with every block.</p>
    <div class="grid" style="gap:10px">
      ${[['nudge', 'Nudge', 'First drift: I tell you, with the time left. You decide what happens.'], ['redirect', 'Redirect', `Still there after ${s.lingerSeconds} seconds, or a second drift: I count down ${s.redirectSeconds}, close the tab and take you back.`], ['lock', 'Lock', 'Third drift: I lock the sites until the block ends. Getting in early takes a 60 second wait. This is the default.']].map(([v, b, d]) => `<label class="choice${proStep(v) ? ' locked' : ''}"><input type="radio" name="limit" value="${v}" ${limit === v ? 'checked' : ''} ${proStep(v) ? 'disabled' : ''}><b>${v === 'nudge' ? 'Only nudge' : `Up to ${b.toLowerCase()}`}${proStep(v) ? PRO_CHIP : ''}</b><span>${d}</span></label>`).join('')}
    </div>
    <p class="hint" style="margin-top:14px">Press "It's for the task" and the page stays open for the whole block. It never counts as a drift.</p>
    <div class="divider"></div>
    ${isPro ? `<label class="toggle"><span><b>Redirect closes every distraction</b><small>Not just the tab you opened: every distracting tab in the window. Each one goes in the log with an undo.</small></span><input type="checkbox" id="r-all" ${s.redirectClosesAll !== false ? 'checked' : ''}></label>`
    : proLock('Want me to act, not just talk?', "On Free I nudge you. On Pro I close the distraction and take you back, or lock it until the block ends.")}
  </div>
  <div class="card"><span class="label">Block by kind of site</span><p class="hint" style="margin-bottom:14px">One tap adds the whole list. Tap again to take it off.</p>
    <div class="row" id="r-presets">${Object.entries(PRESETS).map(([n, l]) => `<button class="chip" data-p="${n}" aria-pressed="${l.every((x) => (s.blocklist || []).includes(x))}">${n}</button>`).join('')}</div>
    <div class="divider"></div>
    <span class="label">Off-task check-in</span>
    <label class="row hint">Offer a block after <input id="r-checkin" class="field num" style="width:70px;height:34px;text-align:center" type="number" min="5" max="120" value="${s.checkinMinutes}"> minutes off task</label>
  </div></div>`;
  document.querySelectorAll('input[name=limit]').forEach((r) => r.addEventListener('change', async () => { await saveSettings({ limit: r.value }); saved(); }));
  if ($('r-all')) $('r-all').addEventListener('change', async () => { await saveSettings({ redirectClosesAll: $('r-all').checked }); saved(); });
  $('r-presets').querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    const l = PRESETS[b.dataset.p], on = l.every((x) => S.settings.blocklist.includes(x));
    await saveSettings({ blocklist: cleanList(on ? S.settings.blocklist.filter((x) => !l.includes(x)) : [...S.settings.blocklist, ...l]) }); b.setAttribute('aria-pressed', String(!on)); saved();
  }));
  $('r-checkin').addEventListener('change', async () => { const n = Math.min(120, Math.max(5, +$('r-checkin').value || 25)); $('r-checkin').value = n; await saveSettings({ checkinMinutes: n }); saved(); });
}

function lists() {
  const s = S.settings;
  $('r-body').innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-h"><span class="label">Sites I keep you off</span><button class="btn sm ghost" id="r-bdef">Defaults</button></div><textarea id="r-block" class="field mono" rows="14" spellcheck="false">${esc((s.blocklist || []).join('\n'))}</textarea><p class="hint" style="margin-top:10px">One per line. <code>youtube.com/shorts</code> blocks only Shorts. <code>reddit.com</code> blocks all of Reddit.</p></div>
    <div class="card"><div class="card-h"><span class="label">Always fine</span><button class="btn sm ghost" id="r-adef">Defaults</button></div><textarea id="r-allow" class="field mono" rows="14" spellcheck="false">${esc((s.allowlist || DEFAULT_ALLOWLIST).join('\n'))}</textarea><p class="hint" style="margin-top:10px">I never question these. Docs, your repo, search.</p></div>
  </div>`;
  $('r-block').addEventListener('change', async () => { await saveSettings({ blocklist: cleanList($('r-block').value.split('\n')) }); saved(); });
  $('r-allow').addEventListener('change', async () => { await saveSettings({ allowlist: cleanList($('r-allow').value.split('\n')) }); saved(); });
  $('r-bdef').addEventListener('click', async () => { await saveSettings({ blocklist: DEFAULT_SETTINGS.blocklist }); lists(); saved(); });
  $('r-adef').addEventListener('click', async () => { await saveSettings({ allowlist: null }); lists(); saved(); });
}

function schedule() {
  const list = S.settings.schedules || [];
  if (!pro()) {
    $('r-body').innerHTML = `<div class="grid g-main"><div class="card"><span class="label">Your schedule</span>${proLock('Blocks that start by themselves', list.length ? `You have ${list.length} scheduled ${list.length === 1 ? 'block' : 'blocks'} saved. They start again the moment you're on Pro.` : 'Pick the days and the time, and I start the block for you. No remembering, no deciding.')}</div></div>`;
    return;
  }
  $('r-body').innerHTML = `<div class="grid g-main">
    <div class="card"><div class="card-h"><span class="label">Your schedule</span><span class="hint">Blocks start by themselves, once a day, in the window you were last in.</span></div>
      <div class="grid" style="gap:10px" id="r-scheds">${list.map((x) => `<div class="sched" data-id="${esc(x.id)}"><span class="when">${esc(x.time)}</span><div><b>${esc(x.task || 'Your work')}</b><br><small>${x.days.length === 7 ? 'Every day' : x.days.length === 5 && !x.days.includes(0) && !x.days.includes(6) ? 'Weekdays' : x.days.map((d) => DAY_FULL[d]).join(', ')} · ${x.length} min</small></div><div class="row"><label class="toggle" title="On or off"><input type="checkbox" data-on ${x.on !== false ? 'checked' : ''} aria-label="On"></label><button class="ibtn" data-del aria-label="Delete">${icon('trash')}</button></div></div>`).join('') || '<div class="empty">No scheduled blocks yet. Add one and you never have to remember to start.</div>'}</div>
    </div>
    <div class="card"><span class="label">New scheduled block</span>
      <div class="grid" style="gap:14px">
        <label class="fl"><span>What for</span><input id="n-task" class="field" maxlength="60" placeholder="Launch post" value="${esc(draft.task)}"></label>
        <div class="fl"><span>Days</span><div class="days" id="n-days">${DAYS.map((d, i) => `<button type="button" data-d="${i}" aria-pressed="${draft.days.includes(i)}" aria-label="${DAY_FULL[i]}">${d}</button>`).join('')}</div></div>
        <div class="f2"><label class="fl"><span>Starts at</span><input id="n-time" class="field num" type="time" value="${esc(draft.time)}"></label><label class="fl"><span>Length</span><select id="n-len" class="field">${[25, 45, 60, 90].map((n) => `<option value="${n}" ${draft.length === n ? 'selected' : ''}>${n} minutes</option>`).join('')}</select></label></div>
        <button class="btn pri" id="n-add">${icon('calendar', 15)}Add to schedule</button>
      </div>
    </div></div>`;
  $('n-days').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const d = +b.dataset.d; draft.days = draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort(); b.setAttribute('aria-pressed', String(draft.days.includes(d))); });
  $('n-add').addEventListener('click', async () => {
    draft.task = $('n-task').value.trim(); draft.time = $('n-time').value || '09:00'; draft.length = +$('n-len').value;
    if (!draft.days.length) return toast('Pick at least one day.');
    await saveSettings({ schedules: [...list, { id: newId(), on: true, ...draft }].sort((a, b) => a.time.localeCompare(b.time)) });
    draft = { days: [1, 2, 3, 4, 5], time: '09:00', length: 45, task: '' }; toast('Scheduled. I\'ll start it for you.'); schedule();
  });
  $('r-scheds').addEventListener('click', async (e) => { const row = e.target.closest('[data-id]'); if (!row || !e.target.closest('[data-del]')) return; await saveSettings({ schedules: list.filter((x) => x.id !== row.dataset.id) }); schedule(); });
  $('r-scheds').addEventListener('change', async (e) => { const row = e.target.closest('[data-id]'); if (!row) return; await saveSettings({ schedules: list.map((x) => (x.id === row.dataset.id ? { ...x, on: e.target.checked } : x)) }); saved(); });
}
