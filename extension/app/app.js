import { siteCategory } from '../lib/core.js';
let siteCats = {};
const recat = (h, c) => (c && c !== 'other' ? c : siteCats[h] || siteCategory('https://' + h)); // older days stored 'other' for sites we now recognise
import { DEFAULT_SETTINGS, DEFAULT_ALLOWLIST, cleanList, dayKey, streak, emptyDay } from '../lib/core.js';
import { fmtHMS } from '../lib/focus.js';
import { loadSetups, saveSetups, forget, edit } from '../lib/setups.js';

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
const send = (m) => new Promise((r) => { try { chrome.runtime.sendMessage(m, (x) => r(chrome.runtime.lastError ? null : x)); } catch (e) { r(null); } });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

let D = { snap: null, activity: {}, stats: {}, days: [], log: [] }, settings = { ...DEFAULT_SETTINGS }, today = { tasks: [] }, view = 'today', range = 1, snapAt = 0, len = 25, plan = null;

// ---------------- data ----------------
async function loadAll() {
  const r = await send({ type: 'snapshot', full: true });
  if (r && r.ok) { D = { snap: r.snap, activity: r.activity || {}, stats: r.stats || {}, days: r.days || [], log: r.log || [] }; snapAt = Date.now(); today = { tasks: r.snap.tasks || [] }; }
  settings = { ...DEFAULT_SETTINGS, ...((await store.get('settings')).settings || {}) };
  siteCats = (await store.get('siteCats')).siteCats || {};
}
async function tickSnap() {
  const r = await send({ type: 'snapshot' });
  if (r && r.ok) { D.snap = r.snap; snapAt = Date.now(); today = { tasks: r.snap.tasks || [] }; }
}
const save = async (patch) => { settings = { ...settings, ...patch }; await store.set({ settings }); };

// ---------------- sprite ----------------
(async () => {
  try {
    const m = await import(chrome.runtime.getURL('bodi/bodi.js')); await m.ready;
    $('logo').innerHTML = m.bodiHTML('hello', { size: 44 });
  } catch (e) { /* no sprite: fine */ }
})();

// ---------------- routing ----------------
function route() {
  const h = location.hash.replace(/^#/, '') || 'today';
  const [v, qs] = h.split('?');
  view = ['today', 'stats', 'setup', 'rules', 'settings'].includes(v) ? v : 'today';
  document.querySelectorAll('.view').forEach((s) => (s.hidden = s.id !== 'v-' + view));
  document.querySelectorAll('#nav a').forEach((a) => (a.dataset.v === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (view === 'setup' && qs) { const t = new URLSearchParams(qs).get('task'); if (t && !$('p-text').value) { $('p-text').value = t; } }
  render(true);
}
addEventListener('hashchange', route);

// ---------------- render ----------------
function sideNow() {
  const s = D.snap; if (!s) return;
  $('side-now').innerHTML = `<i class="dot ${s.block && !s.block.paused ? 'on' : s.off ? 'off' : ''}"></i><span>${s.block ? esc(s.block.task) : s.host ? 'On ' + esc(s.host) : 'Here'}</span>`;
}

function tile(v, l, sub) { return `<div class="tile"><b>${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`; }

function renderToday(full) {
  const s = D.snap; if (!s) return;
  const h = new Date().getHours();
  $('greet').textContent = h < 12 ? 'Morning.' : h < 18 ? 'Afternoon.' : 'Evening.';
  const left = (s.tasks || []).filter((t) => !t.done).length;
  $('greet-sub').textContent = left ? `${left} ${left === 1 ? 'thing' : 'things'} left today.` : s.tasks && s.tasks.length ? 'Everything on the list is done. Proud of you.' : 'What needs to get done today?';
  const run = !!s.block;
  $('lock-idle').hidden = run; $('lock-run').hidden = !run;
  $('l-mode').textContent = settings.mode;
  if (run) {
    const el = Date.now() - snapAt, ms = s.block.paused ? s.block.leftMs : s.block.leftMs - el;
    $('r-left').textContent = clock(ms); $('r-task').textContent = (s.block.paused ? 'Paused. ' : '') + s.block.task;
    $('r-pause').textContent = s.block.paused ? 'Resume' : 'Pause';
  }
  $('blockpill').hidden = !run; if (run) $('blockpill').textContent = `${clock(s.block.paused ? s.block.leftMs : s.block.leftMs - (Date.now() - snapAt))} left`;
  const el = s.idle ? 0 : Date.now() - snapAt;
  const running = run && !s.block.paused;
  $('tiles').innerHTML = [
    tile(fmtHMS(s.lockedMs + (running ? el : 0)), 'locked in'), tile(fmtHMS(s.offMs + (s.off ? el : 0)), 'off task'),
    tile(fmtHMS(s.activeMs + el * 0), 'really working', 'clicking, typing, scrolling or playing sound'), tile(`${s.streak} ${s.streak === 1 ? 'day' : 'days'}`, 'streak', s.longestMs ? `longest stretch ${fmtHMS(s.longestMs)}` : ''),
  ].join('');
  if (full) {
    $('tasks').innerHTML = (s.tasks || []).map((t) => `<li class="${t.done ? 'done' : ''}"><input type="checkbox" data-id="${t.id}" ${t.done ? 'checked' : ''} aria-label="Done"><span>${esc(t.text)}</span>${t.done ? '' : `<a class="btn sm" href="#setup?task=${encodeURIComponent(t.text)}">Set me up</a>`}<button class="btn sm ghost" data-rm="${t.id}" aria-label="Remove">×</button></li>`).join('') || '<li><span class="hint" style="margin:0">Nothing yet. Add what you need to get done.</span></li>';
    $('tasks').querySelectorAll('input').forEach((i) => i.addEventListener('change', async () => { await send({ type: 'today-toggle', id: i.dataset.id }); await tickSnap(); render(true); }));
    $('tasks').querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', async () => { await send({ type: 'today-remove', id: b.dataset.rm }); await tickSnap(); render(true); }));
    $('top-today').innerHTML = topRows(D.activity[dayKey(Date.now())], 6);
    $('actlog').innerHTML = logRows(D.log.slice(0, 6)) || '<li><span class="hint" style="margin:0">Nothing yet. When I close or block something, it shows up here, with an undo.</span></li>';
    bindUndo($('actlog'));
  }
}

function topRows(day, n) {
  const sites = Object.entries((day && day.sites) || {}).map(([host, v]) => ({ host, ms: v.ms })).sort((a, b) => b.ms - a.ms).slice(0, n);
  if (!sites.length) return '<li><span class="hint" style="margin:0">Nothing counted yet.</span></li>';
  const max = sites[0].ms || 1;
  return sites.map((x) => `<li><span>${esc(x.host)}</span><span>${fmtHMS(x.ms)}</span><i><b style="width:${Math.max(3, Math.round((x.ms / max) * 100))}%"></b></i></li>`).join('');
}
function logRows(rows) {
  return rows.map((e) => `<li class="${e.undone ? 'undone' : ''}"><div><b>${esc(e.title || e.host || '')}</b><small>${e.type === 'closed' ? 'Closed' : e.type === 'action' ? esc((e.tool || '').replace(/_/g, ' ')) : 'Blocked'} · ${new Date(e.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div>${e.undone ? '' : `<button class="btn sm" data-undo="${e.id}">Undo</button>`}</li>`).join('');
}
function bindUndo(root) { root.querySelectorAll('[data-undo]').forEach((b) => b.addEventListener('click', async () => { await send({ type: 'undo', id: b.dataset.undo }); await loadAll(); render(true); })); }

// ---- stats ----
const CAT_COLOR = { video: '#F0612A', social: '#D6457A', news: '#C98A0E', shopping: '#9B5DE5', games: '#E4572E', music: '#1DB954', ai: '#0F6E68', search: '#5C7C99', mail: '#4C8DDB', dev: '#3B4A5A', learning: '#2E9E6B', work: '#2A74D2', finance: '#B08D57', other: '#8FA7C4' };
function daysInRange(n) { const out = []; for (let i = 0; i < n; i++) { const d = new Date(); d.setDate(d.getDate() - i); out.push(dayKey(d.getTime())); } return out; }

function renderStats() {
  const days = daysInRange(range);
  let open = 0, active = 0, locked = 0, off = 0, drifts = 0, blocks = 0, longest = 0, clicks = 0, keys = 0;
  const sites = {}, cats = {}, tasks = {}, hours = Array.from({ length: 24 }, () => ({ ms: 0, locked: 0, off: 0 }));
  for (const d of days) {
    const a = D.activity[d], st = D.stats[d] || emptyDay();
    locked += st.locked; off += st.off; drifts += st.drifts || 0; blocks += st.finished || 0; longest = Math.max(longest, st.longest || 0);
    if (!a) continue;
    for (const [h, v] of Object.entries(a.sites)) {
      const e = sites[h] || (sites[h] = { ms: 0, active: 0, clicks: 0, keys: 0, cat: recat(h, v.cat) }); e.ms += v.ms; e.active += v.active || 0; e.clicks += v.clicks || 0; e.keys += v.keys || 0;
      open += v.ms; active += v.active || 0; clicks += v.clicks || 0; keys += v.keys || 0; cats[recat(h, v.cat)] = (cats[recat(h, v.cat)] || 0) + v.ms;
    }
    for (const [t, ms] of Object.entries(a.tasks || {})) tasks[t] = (tasks[t] || 0) + ms;
    for (const [h, v] of Object.entries(a.hours || {})) { const x = hours[+h]; x.ms += v.ms; x.locked += v.locked; x.off += v.off; }
  }
  // today runs to the second: fold in the open interval
  const s = D.snap;
  if (range === 1 && s) { const el = s.idle ? 0 : Date.now() - snapAt; open = s.openMs + el; locked = s.lockedMs + (s.block && !s.block.paused ? el : 0); off = s.offMs + (s.off ? el : 0); active = s.activeMs; }
  const focus = open ? Math.max(0, Math.round((1 - off / open) * 100)) : 0;
  $('s-tiles').innerHTML = [
    tile(fmtHMS(open), 'time on the web', range === 1 ? `${fmtHMS(active)} really working` : `${fmtHMS(active)} really working`),
    tile(fmtHMS(locked), 'locked in', `${blocks} ${blocks === 1 ? 'block' : 'blocks'} finished`),
    tile(fmtHMS(off), 'off task', `${drifts} ${drifts === 1 ? 'drift' : 'drifts'}`),
    tile(`${focus}%`, 'focus', longest ? `longest stretch ${fmtHMS(longest)}` : `${clicks} clicks · ${keys} keys`),
  ].join('');
  $('hours-title').textContent = range === 1 ? 'By the hour, today' : `By the hour, last ${range} days`;
  const maxH = Math.max(1, ...hours.map((h) => h.ms));
  $('hours').innerHTML = hours.map((h, i) => { const hh = Math.round((h.ms / maxH) * 100), lk = h.ms ? (h.locked / h.ms) * 100 : 0, of = h.ms ? (h.off / h.ms) * 100 : 0; return `<div class="h" title="${i}:00 · ${fmtHMS(h.ms)} (${fmtHMS(h.locked)} locked in, ${fmtHMS(h.off)} off task)"><div class="bars" style="height:${hh}%"><i class="lk" style="height:${lk}%"></i><i class="of" style="height:${of}%"></i><i class="ot" style="flex:1"></i></div><small>${i % 3 === 0 ? i : ''}</small></div>`; }).join('');
  const rows = Object.entries(sites).sort((a, b) => b[1].ms - a[1].ms).slice(0, 25);
  $('sites').innerHTML = `<tr><th>Site</th><th>Kind</th><th>Time</th><th>Working</th><th>Clicks</th></tr>` + (rows.map(([h, v]) => `<tr><td title="${esc(h)}">${esc(h)}</td><td><span class="cat">${esc(v.cat)}</span></td><td>${fmtHMS(v.ms)}</td><td>${fmtHMS(v.active)}</td><td>${v.clicks}</td></tr>`).join('') || '<tr><td colspan="5" class="hint">Nothing counted yet. Browse a little and it fills in.</td></tr>');
  const totalC = Object.values(cats).reduce((a, b) => a + b, 0) || 1;
  $('cats').innerHTML = `<div class="catbar">${Object.entries(cats).map(([c, ms]) => `<i style="width:${(ms / totalC) * 100}%;background:${CAT_COLOR[c] || '#8FA7C4'}"></i>`).join('')}</div><div class="cl">${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, ms]) => `<span style="--c:${CAT_COLOR[c] || '#8FA7C4'}">${esc(c)} ${fmtHMS(ms)}</span>`).join('') || '<span class="hint">No data yet</span>'}</div>`;
  const tr = Object.entries(tasks).sort((a, b) => b[1] - a[1]).slice(0, 6);
  $('s-tasks').innerHTML = tr.length ? tr.map(([t, ms]) => `<li><span>${esc(t)}</span><span>${fmtHMS(ms)}</span></li>`).join('') : '<li><span class="hint" style="margin:0">Time per task shows up once you lock in on something.</span></li>';
  $('notes').innerHTML = notes(hours, sites, days).map((n) => `<li>${esc(n[0])}<small>${esc(n[1])}</small></li>`).join('');
  $('trend-card').hidden = range === 1;
  if (range > 1) {
    const list = days.slice().reverse(); const per = list.map((d) => { const a = D.activity[d]; const ms = a ? Object.values(a.sites).reduce((n, v) => n + v.ms, 0) : 0; const st = D.stats[d] || emptyDay(); return { d, ms, off: st.off, locked: st.locked }; });
    const mx = Math.max(1, ...per.map((x) => x.ms));
    $('trend').innerHTML = per.map((x) => `<div class="d" title="${x.d} · ${fmtHMS(x.ms)} · ${fmtHMS(x.locked)} locked in · ${fmtHMS(x.off)} off task"><div class="bars" style="height:${Math.round((x.ms / mx) * 100)}%"><i class="lk" style="height:${x.ms ? (x.locked / x.ms) * 100 : 0}%;background:#2E9E5B"></i><i class="of" style="height:${x.ms ? (x.off / x.ms) * 100 : 0}%;background:var(--acc)"></i><i style="flex:1"></i></div></div>`).join('');
  }
}

// cheap math on data Bodi already has: no AI
function notes(hours, sites, days) {
  const out = [];
  const bestH = hours.map((h, i) => ({ i, v: h.locked })).sort((a, b) => b.v - a.v)[0];
  if (bestH && bestH.v > 60000) out.push([`You focus best around ${bestH.i}:00.`, `${fmtHMS(bestH.v)} locked in then, your most of any hour.`]);
  const worstH = hours.map((h, i) => ({ i, v: h.off })).sort((a, b) => b.v - a.v)[0];
  if (worstH && worstH.v > 60000) out.push([`You drift most around ${worstH.i}:00.`, `${fmtHMS(worstH.v)} off task in that hour. I'll check in just before.`]);
  const trap = Object.entries(sites).filter(([, v]) => v.cat === 'video' || v.cat === 'social').sort((a, b) => b[1].ms - a[1].ms)[0];
  if (trap) out.push([`${trap[0]} is your biggest time sink.`, `${fmtHMS(trap[1].ms)} over ${days.length === 1 ? 'today' : days.length + ' days'}. Want it on your block list?`]);
  const ratio = (() => { let a = 0, o = 0; for (const [, v] of Object.entries(sites)) { a += v.active; o += v.ms; } return o ? a / o : 0; })();
  if (ratio) out.push([`You're really working ${Math.round(ratio * 100)}% of the time you're on a page.`, 'Clicking, typing, scrolling or playing sound counts. The rest is a page just sitting open.']);
  if (!out.length) out.push(['Not enough yet.', 'Keep Bodi on for a day and I\'ll start noticing things about how you work.']);
  return out;
}

// ---------------- setup ----------------
const STEP_LABEL = {
  create_file: (a) => [`Make a ${({ doc: 'Google Doc', sheet: 'Google Sheet', slides: 'Google Slides' })[a.kind]}: "${a.title}"`, a.starter ? 'with a starter checklist' : ''],
  open_tabs: (a) => [`Open ${a.urls.length} ${a.urls.length === 1 ? 'page' : 'pages'}${a.group_title ? ` in a group called "${a.group_title}"` : ''}`, a.urls.map((u) => { try { return new URL(u).hostname; } catch { return u; } }).join(', ')],
  group_tabs: (a) => [`Group your tabs about ${a.match.join(', ')} as "${a.title}"`, ''],
  close_tabs_except: (a) => [`Close the clutter, keeping ${a.keep.join(', ')}`, 'You can bring them all back'],
  block_sites: (a) => [`Block ${a.sites.join(', ')} for ${a.minutes} minutes`, ''],
  start_block: (a) => [`Start a ${a.minutes} minute block on ${a.task}`, ''],
};
const ASK_TEXT = { create_doc: 'making files in your Drive', open: 'opening tabs', group: 'grouping tabs', close_tabs: 'closing tabs', block: 'blocking sites', start: 'starting a block' };

const stepSummary = (steps) => (steps || []).map((s) => (STEP_LABEL[s.name] ? STEP_LABEL[s.name](s.args || {})[0] : s.name)).join(' · ');

// First time for this kind of job: Bodi says so, shows what it would do, and asks how you'd want it. A job it has done
// before: Bodi does it your usual way. Either way, what you say you want is remembered when the plan runs.
function showPlan(opts = {}) {
  const p = plan;
  $('plan-steps').innerHTML = p.steps.map((s) => { const [a, b] = STEP_LABEL[s.name](s.args); return `<li><div>${esc(a)}${b ? `<small>${esc(b)}</small>` : ''}</div></li>`; }).join('');
  $('plan-say').textContent = p.say;
  const changed = p.feedbacks.length > 0;
  if (p.firstTime) {
    $('plan-badge').textContent = 'First time'; $('plan-badge').className = 'badge new';
    $('plan-head').textContent = changed ? 'Here it is with your changes' : "This is my first time setting you up for something like this";
    $('plan-note').textContent = changed ? "I'll remember this, so next time you won't have to say it again." : "Here's how I'd do it. Tell me how you'd want it, and I'll remember for next time.";
  } else {
    $('plan-badge').textContent = 'Your usual'; $('plan-badge').className = 'badge known';
    $('plan-head').textContent = changed ? `Updated: ${p.title}` : `I've set you up for "${p.title}" before`;
    $('plan-note').textContent = changed ? "I'll do it this way from now on." : 'So this is your usual way, with the details swapped for this one.';
  }
  const asking = !!p.ask || !!opts.open || p.firstTime; // a first time always invites you to say how you'd want it
  $('plan-q').hidden = !asking;
  $('plan-q-text').textContent = p.ask || (p.firstTime ? 'Anything you want different?' : 'What should be different? I will remember it.');
  $('plan-how').value = '';
  $('plan-change').hidden = asking;
  $('plan-ask').hidden = !p.unasked.length;
  if (p.unasked.length) $('plan-ask-text').textContent = `First time I'd be ${p.unasked.map((k) => ASK_TEXT[k] || k).join(', ')}. Okay?`;
  $('plan-always').hidden = !p.unasked.length;
  $('plan-yes').textContent = p.unasked.length ? 'Yes, do it' : (p.firstTime && !changed ? 'Do it as suggested' : 'Do it');
  $('plan-out').textContent = '';
  $('plan-card').hidden = false; $('plan-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
async function doPlan(feedback = '') {
  const again = !!(feedback && plan);
  const text = again ? plan.text : $('p-text').value.trim();
  if (text.length < 3) { $('p-state').textContent = 'Tell me what you need to get done first.'; return; }
  const stateEl = again ? $('plan-redo-state') : $('p-state');
  $('p-go').disabled = true; $('plan-redo').disabled = true; stateEl.textContent = 'Thinking…';
  if (!again) { $('plan-card').hidden = true; $('plan-out').textContent = ''; }
  const r = await send({ type: 'plan-request', text, feedback, previous: again ? plan.steps : undefined });
  $('p-go').disabled = false; $('plan-redo').disabled = false;
  if (!r || !r.ok) { stateEl.textContent = (r && r.line) || 'I could not reach my brain. Try again in a minute.'; return; }
  if (r.nothing) { stateEl.textContent = r.reply || "Nothing to set up. I'll be here when you need me."; if (!again) $('plan-card').hidden = true; return; }
  stateEl.textContent = '';
  const prev = again ? plan : null;
  plan = {
    text, steps: r.steps, unasked: r.unasked || [], say: r.reply, ask: r.ask || '',
    title: r.title || (prev && prev.title) || 'This kind of job',
    matchId: r.matched || (prev && prev.matchId) || '',
    firstTime: prev ? prev.firstTime : !r.matched,
    feedbacks: prev ? [...prev.feedbacks, feedback] : [],
  };
  showPlan();
}
async function runPlan(consent) {
  if (!plan) return;
  $('plan-yes').disabled = true; $('plan-out').textContent = 'On it…';
  const learn = { matchId: plan.matchId, title: plan.title, request: plan.text, how: plan.feedbacks.join('. ') };
  const r = await send({ type: 'plan-run', steps: plan.steps, consent, task: plan.text.split('\n')[0].slice(0, 60), learn });
  $('plan-yes').disabled = false;
  if (!r || !r.ok) { $('plan-out').textContent = (r && r.line) || 'That did not work. Nothing was changed.'; return; }
  const memo = r.learned ? (r.learned.isNew ? ` I'll remember how you like "${r.learned.title}".` : ` I've updated how I do "${r.learned.title}".`) : '';
  $('plan-out').innerHTML = esc(r.results.join(' ') + memo) + ` <button class="btn sm" id="plan-undo">Undo all of it</button>`;
  $('plan-undo').addEventListener('click', async () => { await send({ type: 'undo-batch', batch: r.batch }); $('plan-out').textContent = 'Undone.'; await loadAll(); render(true); });
  plan = null; $('plan-q').hidden = true; $('plan-change').hidden = true; await loadAll(); await renderSetups(); render(true);
}

// What Bodi has learned, with the power to fix it or forget it.
async function renderSetups() {
  const list = await loadSetups(store);
  $('p-chips').hidden = !list.length;
  $('p-chips').innerHTML = list.slice(0, 6).map((s) => `<button class="preset" data-title="${esc(s.title)}">${esc(s.title)}</button>`).join('');
  $('p-chips').querySelectorAll('[data-title]').forEach((b) => b.addEventListener('click', () => { const t = $('p-text'); if (!t.value.trim()) t.value = b.dataset.title + ' '; t.focus(); }));
  $('setups-wipe').hidden = !list.length;
  $('setups').innerHTML = list.map((s) => `<li data-id="${esc(s.id)}"><div><b>${esc(s.title)}</b><small>Done ${s.uses || 1} ${(s.uses || 1) === 1 ? 'time' : 'times'}, last ${new Date(s.updatedAt || s.createdAt || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' })}</small></div><div class="acts"><button class="btn sm" data-edit>Edit</button><button class="btn sm ghost" data-del>Forget</button></div><p class="how${s.how ? '' : ' empty'}">${s.how ? esc(s.how) : 'You had no special instructions. I use my own judgement.'}</p><small style="grid-column:1/-1">${esc(stepSummary(s.steps))}</small></li>`).join('')
    || '<li class="empty-state"><span class="hint" style="margin:0">Nothing yet. Set me up for something and I\'ll learn how you like it.</span></li>';
}
$('setups').addEventListener('click', async (e) => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  const id = li.dataset.id;
  if (e.target.closest('[data-del]')) {
    if (!confirm('Forget how I set you up for this?')) return;
    await saveSetups(store, forget(await loadSetups(store), id)); await renderSetups(); return;
  }
  if (e.target.closest('[data-edit]')) {
    const s = (await loadSetups(store)).find((x) => x.id === id); if (!s) return;
    const how = li.querySelector('.how');
    const ta = document.createElement('textarea'); ta.className = 'field'; ta.rows = 2; ta.maxLength = 400; ta.value = s.how || ''; ta.placeholder = 'How you want this kind of job set up';
    how.replaceWith(ta);
    li.querySelector('.acts').innerHTML = '<button class="btn sm pri" data-save>Save</button><button class="btn sm ghost" data-cancel>Cancel</button>'; ta.focus();
    return;
  }
  if (e.target.closest('[data-save]')) { await saveSetups(store, edit(await loadSetups(store), id, { how: li.querySelector('textarea').value })); await renderSetups(); return; }
  if (e.target.closest('[data-cancel]')) await renderSetups();
});
$('setups-wipe').addEventListener('click', async () => { if (!confirm('Forget everything I have learned about how you like things set up?')) return; await saveSetups(store, []); await renderSetups(); });

async function doEssay() {
  const msg = { type: 'setup-essay', task: $('e-task').value.trim(), prompt: $('e-prompt').value.trim(), sources: $('e-src').value, author: $('e-author').value.trim(), style: $('e-style').value, instructor: $('e-instr').value.trim(), course: $('e-course').value.trim(), startBlock: true };
  if (msg.prompt.length < 20) { $('e-state').textContent = 'Paste the prompt or rubric first. A sentence or two is enough.'; return; }
  await store.set({ essayProfile: { author: msg.author, style: msg.style, instructor: msg.instructor, course: msg.course } });
  $('e-go').disabled = true; $('e-state').textContent = 'Setting you up…';
  let r = await send(msg);
  if (r && r.needsConsent) { if (confirm(r.text)) r = await send({ ...msg, consent: 'once' }); else { $('e-state').textContent = 'No problem.'; $('e-go').disabled = false; return; } }
  $('e-go').disabled = false;
  $('e-state').textContent = r && r.ok === false ? r.line : r && r.line ? r.line : 'Done. Your doc is open. Undo is in Recent setups.';
  await loadAll(); render(true);
}

function recent() {
  const batches = [];
  for (const e of D.log) { if (e.batch && e.type === 'action' && !batches.includes(e.batch)) batches.push(e.batch); }
  $('recent').innerHTML = batches.slice(0, 5).map((b) => { const es = D.log.filter((x) => x.batch === b); const undone = es.every((x) => x.undone); return `<li class="${undone ? 'undone' : ''}"><div><b>${esc(es.filter((x) => x.type === 'action').map((x) => x.title).join(' · '))}</b><small>${new Date(es[0].ts).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</small></div>${undone ? '' : `<button class="btn sm" data-batch="${b}">Undo all</button>`}</li>`; }).join('') || '<li><span class="hint" style="margin:0">Nothing set up yet.</span></li>';
  $('recent').querySelectorAll('[data-batch]').forEach((b) => b.addEventListener('click', async () => { await send({ type: 'undo-batch', batch: b.dataset.batch }); await loadAll(); render(true); }));
}

// ---------------- rules ----------------
const PRESETS = {
  Social: ['instagram.com', 'tiktok.com', 'x.com', 'facebook.com', 'snapchat.com', 'reddit.com', 'discord.com'],
  Video: ['youtube.com/shorts', 'netflix.com', 'twitch.tv', 'hulu.com', 'disneyplus.com'],
  Shopping: ['amazon.com', 'ebay.com', 'etsy.com', 'temu.com', 'shein.com'],
  News: ['cnn.com', 'bbc.com', 'nytimes.com', 'foxnews.com', 'theguardian.com'],
  Games: ['store.steampowered.com', 'roblox.com', 'poki.com', 'crazygames.com', 'miniclip.com'],
};
function renderRules() {
  document.querySelectorAll('input[name=mode]').forEach((r) => (r.checked = r.value === settings.mode));
  $('r-all').checked = settings.redirectClosesAll !== false;
  $('r-block').value = (settings.blocklist || []).join('\n');
  $('r-allow').value = (settings.allowlist || DEFAULT_ALLOWLIST).join('\n');
  $('presets').innerHTML = Object.entries(PRESETS).map(([n, list]) => `<button class="preset" data-p="${n}" aria-pressed="${list.every((x) => settings.blocklist.includes(x))}">${n}</button>`).join('');
  $('presets').querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    const list = PRESETS[b.dataset.p]; const on = list.every((x) => settings.blocklist.includes(x));
    await save({ blocklist: cleanList(on ? settings.blocklist.filter((x) => !list.includes(x)) : [...settings.blocklist, ...list]) }); flash(); renderRules();
  }));
}
function flash() { $('r-saved').textContent = 'Saved.'; clearTimeout(flash.t); flash.t = setTimeout(() => ($('r-saved').textContent = ''), 1500); }

function renderSettings() {
  $('c-on').checked = settings.companion !== false; $('c-nudge').value = settings.nudgeLevel || 'normal'; $('c-vision').checked = !!settings.visionOn;
}

function render(full) {
  sideNow();
  if (view === 'today') renderToday(full);
  else if (view === 'stats') renderStats();
  else if (view === 'setup' && full) { recent(); renderSetups(); }
  else if (view === 'rules' && full) renderRules();
  else if (view === 'settings' && full) renderSettings();
}

// ---------------- events ----------------
document.querySelectorAll('#l-lens .chip').forEach((c) => c.addEventListener('click', () => { len = +c.dataset.len; document.querySelectorAll('#l-lens .chip').forEach((x) => x.setAttribute('aria-checked', String(x === c))); }));
$('l-go').addEventListener('click', async () => { const win = (await chrome.windows.getCurrent()).id; await send({ type: 'start', task: $('l-task').value.trim(), length: len, windowId: win }); await tickSnap(); render(true); });
$('r-pause').addEventListener('click', async () => { await send({ type: D.snap.block && D.snap.block.paused ? 'resume' : 'pause' }); await tickSnap(); render(true); });
$('r-end').addEventListener('click', async () => { await send({ type: 'end' }); await loadAll(); render(true); });
$('t-form').addEventListener('submit', async (e) => { e.preventDefault(); const t = $('t-in').value.trim(); if (!t) return; await send({ type: 'today-add', text: t }); $('t-in').value = ''; await tickSnap(); render(true); });
document.querySelectorAll('#range button').forEach((b) => b.addEventListener('click', () => { range = +b.dataset.r; document.querySelectorAll('#range button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); renderStats(); }));
$('p-go').addEventListener('click', () => doPlan());
$('plan-redo').addEventListener('click', () => { const t = $('plan-how').value.trim(); if (!t) { $('plan-redo-state').textContent = 'Tell me what you would want first.'; return; } doPlan(t); });
$('plan-change').addEventListener('click', () => { showPlan({ open: true }); $('plan-how').focus(); });
$('plan-yes').addEventListener('click', () => runPlan('once'));
$('plan-always').addEventListener('click', () => runPlan('always'));
$('plan-no').addEventListener('click', () => { $('plan-card').hidden = true; plan = null; });
$('e-go').addEventListener('click', doEssay);
document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', async () => { await save({ mode: r.value }); flash(); }));
$('r-all').addEventListener('change', async () => { await save({ redirectClosesAll: $('r-all').checked }); flash(); });
$('r-block').addEventListener('change', async () => { await save({ blocklist: cleanList($('r-block').value.split('\n')) }); flash(); renderRules(); });
$('r-allow').addEventListener('change', async () => { await save({ allowlist: cleanList($('r-allow').value.split('\n')) }); flash(); });
$('c-on').addEventListener('change', () => save({ companion: $('c-on').checked }));
$('c-nudge').addEventListener('change', () => save({ nudgeLevel: $('c-nudge').value }));
$('c-vision').addEventListener('change', () => save({ visionOn: $('c-vision').checked }));

function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
$('x-json').addEventListener('click', () => download('bodi-data.json', JSON.stringify({ activity: D.activity, stats: D.stats, days: D.days }, null, 2), 'application/json'));
$('x-csv').addEventListener('click', () => {
  const rows = [['day', 'site', 'kind', 'seconds', 'working_seconds', 'clicks', 'keys', 'scrolls']];
  for (const [d, a] of Object.entries(D.activity)) for (const [h, v] of Object.entries(a.sites)) rows.push([d, h, v.cat, Math.round(v.ms / 1000), Math.round((v.active || 0) / 1000), v.clicks || 0, v.keys || 0, v.scrolls || 0]);
  download('bodi-sites.csv', rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
});
$('x-wipe').addEventListener('click', async () => { if (!confirm('Delete all your stats and activity from this browser? This can\'t be undone.')) return; await store.remove(['activity', 'stats', 'days', 'log']); await loadAll(); render(true); });

// ---------------- go ----------------
(async () => {
  await loadAll(); route();
  setInterval(async () => { await tickSnap(); render(false); }, 1000);
  setInterval(async () => { await loadAll(); render(view === 'today' ? false : false); if (view === 'stats') renderStats(); }, 6000);
})();
