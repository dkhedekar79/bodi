import '../bodi/bodi.js';
import { icon, hydrateIcons } from '../shared/icons.js';
import { openSite } from '../lib/site.js';
import { streak, msToMin, dayKey, emptyDay, LINES, topSites, ranMs } from '../lib/core.js';

const $ = (id) => document.getElementById(id);
let state = { block: null, stats: {}, days: [], log: [], activity: {}, track: {} };
let len = 25, stopwatch = false;
let faceState = '';
let myWindowId = null;

function setFace(s) {
  if (s === faceState) return;
  faceState = s;
  $('sprite').setAttribute('moment', s);
}

const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
};

async function read() {
  const d = await chrome.storage.local.get(['block', 'stats', 'days', 'log', 'activity', 'track']);
  state = { block: d.block || null, stats: d.stats || {}, days: d.days || [], log: d.log || [], activity: d.activity || {}, track: d.track || {} };
}

function render() {
  const now = Date.now();
  const b = state.block;
  if (!$('connect').hidden) return;
  $('idle').hidden = !!b;
  $('active').hidden = !b;
  const today = state.stats[dayKey(now)] || emptyDay();
  // include the live block time that the background hasn't booked yet
  $('s-locked').textContent = msToMin(today.locked);
  $('s-off').textContent = msToMin(today.off);
  const st = streak(state.days, now);
  $('s-streak').textContent = st;
  $('s-streak-l').textContent = st === 1 ? 'day streak' : 'days streak';

  if (b) {
    const msLeft = b.paused ? b.remainingMs : b.endsAt - now;
    $('left').textContent = fmt(b.stopwatch ? ranMs(b, now) : msLeft);
    $('bar').hidden = !!b.stopwatch;
    const onBreak = now < (b.breakUntil || 0);
    $('what').textContent = onBreak ? `Break. ${b.task}` : b.paused ? `Paused. ${b.task}` : b.task;
    const total = b.length * 60000;
    $('prog').style.width = `${100 * (1 - Math.min(1, Math.max(0, msLeft / total)))}%`;
    $('pause').innerHTML = b.paused ? `${icon('play', 14)}Resume` : `${icon('pause', 14)}Pause`;
    $('state').textContent = onBreak ? 'On a break' : b.paused ? 'Paused' : 'Locked in';
    setFace(onBreak ? 'break' : 'block-running');
    $('say').textContent = onBreak ? 'Break. I\'ll call you back.' : b.paused ? 'Paused. Say when.' : "I've got you.";
  } else {
    setFace([3, 7, 14, 30, 50, 100, 365].includes(st) ? 'streak' : 'idle');
    $('say').textContent = LINES.idle;
    $('state').textContent = st ? `${st} day streak` : 'Bodi';
  }
  renderNow(now);
  renderMonth(now);
  renderLog();
}

function renderNow(now) {
  const top = topSites(state.activity[dayKey(now)], 4).filter((x) => x.ms >= 60000);
  $('no-sites').hidden = top.length > 0;
  const ul = $('top-sites');
  ul.innerHTML = '';
  const max = top.length ? top[0].ms : 1;
  for (const x of top) {
    const li = document.createElement('li');
    const a = document.createElement('span'); a.textContent = x.host;
    const b = document.createElement('span'); b.textContent = `${Math.round(x.ms / 60000)}m`;
    const bar = document.createElement('i'); const f = document.createElement('b'); f.style.width = Math.max(4, Math.round((x.ms / max) * 100)) + '%'; bar.append(f);
    li.append(a, b, bar); ul.append(li);
  }
}

/** A square a day, a column a week, brighter the longer you focused. Mondays are at the top. */
function renderMonth(now) {
  const at = new Date(now); at.setHours(12, 0, 0, 0);
  const start = new Date(at); start.setDate(at.getDate() - ((at.getDay() + 6) % 7) - 28);
  const cells = []; let total = 0;
  for (const d = new Date(start); d <= at; d.setDate(d.getDate() + 1)) {
    const m = msToMin((state.stats[dayKey(d.getTime())] || emptyDay()).locked); total += m;
    cells.push(`<i data-l="${m <= 0 ? 0 : m < 30 ? 1 : m < 60 ? 2 : m < 120 ? 3 : 4}" title="${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}: ${m} min"></i>`);
  }
  const html = cells.join('');
  if ($('month').dataset.k === html) return;
  $('month').dataset.k = html; $('month').innerHTML = html;
  const label = total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${total % 60} min`;
  $('month-t').textContent = label;
  $('month').setAttribute('aria-label', `${label} of focus in the last five weeks`);
}

function renderLog() {
  const rows = state.log.slice(0, 6);
  $('logsec').hidden = rows.length === 0;
  const first = rows[0];
  const batchN = first && first.batch && !first.undone ? state.log.filter((x) => x.batch === first.batch && !x.undone).length : 0;
  $('undo-all').hidden = batchN < 2;
  $('undo-all').dataset.batch = batchN ? first.batch : '';
  const ul = $('log');
  ul.innerHTML = '';
  for (const e of rows) {
    const li = document.createElement('li');
    if (e.undone) li.className = 'undone';
    const t = document.createElement('div'); t.className = 't';
    const b = document.createElement('b'); b.textContent = e.title || e.host;
    const sm = document.createElement('small');
    const when = new Date(e.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    sm.textContent = `${e.type === 'closed' ? 'Closed' : 'Blocked'} ${e.host} · ${when}`;
    t.append(b, sm);
    li.append(t);
    if (!e.undone) {
      const u = document.createElement('button');
      u.className = 'btn sm'; u.textContent = 'Undo';
      u.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'undo', id: e.id }));
      li.append(u);
    }
    ul.append(li);
  }
}

function setLen(n) {
  len = Math.min(90, Math.max(1, Math.round(+n) || 25));
  $('len').value = len;
  if (document.activeElement !== $('mins')) $('mins').value = len; // not while you're typing in it
  $('len').style.setProperty('--at', `${Math.max(0, (100 * (len - 5)) / 85)}%`);
}
function setStopwatch(on) {
  stopwatch = on;
  $('mode').setAttribute('aria-pressed', String(on));
  $('up').hidden = !on; $('set').hidden = on; $('len').hidden = on;
}
$('mode').addEventListener('click', () => setStopwatch(!stopwatch));
$('mins').addEventListener('focus', () => $('mins').select());
$('mins').addEventListener('input', () => { $('mins').value = $('mins').value.replace(/\D/g, ''); if (+$('mins').value) setLen($('mins').value); });
$('mins').addEventListener('blur', () => { $('mins').value = len; });
$('mins').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('mins').blur(); });
$('len').addEventListener('input', () => setLen($('len').value));
$('undo-all').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'undo-batch', batch: $('undo-all').dataset.batch }));
const go = async (page, fill) => { await openSite(page, fill); window.close(); };
$('to-setup').addEventListener('click', () => go('setup', { task: $('task').value.trim(), minutes: len, stopwatch }));
$('go').addEventListener('click', async () => {
  const task = $('task').value.trim();
  try { await chrome.storage.local.set({ lastTask: task, lastLen: len, lastStopwatch: stopwatch }); } catch (e) {}
  await chrome.runtime.sendMessage({ type: 'start', task, windowId: myWindowId ?? undefined, length: len, stopwatch });
  await read(); render();
});
$('task').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('go').click(); });
$('pause').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: state.block?.paused ? 'resume' : 'pause' });
});
$('end').addEventListener('click', async () => { await chrome.runtime.sendMessage({ type: 'end' }); });
$('chatkey').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌃⌘B' : 'Alt+Space';
$('openapp').addEventListener('click', () => go(state.block ? 'focus' : 'home'));
$('chat').addEventListener('click', async (e) => { e.preventDefault(); await chrome.runtime.sendMessage({ type: 'open-chat' }); window.close(); });
$('settings').addEventListener('click', (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL('app/app.html#settings') }); window.close(); });
// Not connected yet, or moving to another workspace: a code to paste on the website, and nothing else until that's done or skipped.
async function showCode(force) {
  const { pairing, solo } = await chrome.storage.local.get(['pairing', 'solo']);
  const on = force || (!pairing && !solo && !state.block);
  $('connect').hidden = !on; $('rest').hidden = on; $('code').hidden = on;
  if (!on) { render(); return; }
  $('say').textContent = pairing ? 'Moving in somewhere new.' : "Let's get connected.";
  $('solo').textContent = pairing ? 'Never mind' : 'Just use the timer for now';
  const r = await chrome.runtime.sendMessage({ type: 'cloud:code' }).catch(() => null);
  $('paircode').textContent = r && r.ok ? r.data.code : 'Close this and try again';
}
$('code').addEventListener('click', (e) => { e.preventDefault(); showCode(true); });
$('solo').addEventListener('click', async () => { await chrome.storage.local.set({ solo: true }); showCode(false); });
$('copycode').addEventListener('click', async () => { await navigator.clipboard.writeText($('paircode').textContent).catch(() => {}); go('connect'); });
chrome.storage.onChanged.addListener((c) => { if (c.pairing) showCode(false); });
chrome.storage.onChanged.addListener(async () => { await read(); render(); });

(async () => {
  hydrateIcons(document);
  const saved = await chrome.storage.local.get(['lastTask', 'lastLen', 'lastStopwatch']);
  if (saved.lastTask) $('task').value = saved.lastTask;
  setLen(saved.lastLen); setStopwatch(!!saved.lastStopwatch);
  try { myWindowId = (await chrome.windows.getCurrent()).id; } catch (e) {}
  await read(); await showCode(false);
  setInterval(render, 1000);
  if (!state.block && !$('rest').hidden) $('task').focus();
})();
