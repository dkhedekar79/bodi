import '../bodi/bodi.js';
import { streak, minLeft, msToMin, dayKey, emptyDay, LINES, LENGTHS, topSites } from '../lib/core.js';

const $ = (id) => document.getElementById(id);
let state = { block: null, stats: {}, days: [], log: [], activity: {}, track: {} };
let len = 25;
let faceState = '';
let setupOpen = false;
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
  $('idle').hidden = !!b || setupOpen;
  $('setup').hidden = !!b || !setupOpen;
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
    $('left').textContent = fmt(msLeft);
    $('what').textContent = b.paused ? `Paused. ${b.task}` : b.task;
    const total = b.length * 60000;
    $('barfill').style.width = Math.min(100, Math.max(0, 100 - (msLeft / total) * 100)) + '%';
    $('pause').textContent = b.paused ? 'Resume' : 'Pause';
    const onBreak = now < (b.breakUntil || 0);
    setFace(onBreak ? 'break' : 'block-running');
    $('say').textContent = b.paused ? 'Paused. Say when.' : onBreak ? 'Break. I\'ll call you back.' : `${minLeft(b, now)} min left. I've got you.`;
  } else {
    setFace(setupOpen ? 'setup' : [3, 7, 14, 30, 50, 100, 365].includes(st) ? 'streak' : 'idle');
    $('say').textContent = LINES.idle;
  }
  renderNow(now);
  renderLog();
}

function renderNow(now) {
  const t = state.track || {};
  const top = topSites(state.activity[dayKey(now)], 4).filter((x) => x.ms >= 60000);
  $('now').hidden = !t.host && !top.length;
  $('now-text').textContent = t.host ? `On ${t.host} for ${Math.max(1, Math.round((now - (t.tabSince || now)) / 60000))} min` : 'Nothing open right now';
  const ul = $('top-sites');
  ul.innerHTML = '';
  const max = top.length ? top[0].ms : 1;
  for (const x of top) {
    const li = document.createElement('li');
    const a = document.createElement('span'); a.textContent = x.host;
    const b = document.createElement('span'); b.textContent = `${Math.round(x.ms / 60000)} min`;
    const bar = document.createElement('i'); const f = document.createElement('b'); f.style.width = Math.max(4, Math.round((x.ms / max) * 100)) + '%'; bar.append(f);
    li.append(a, b, bar); ul.append(li);
  }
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
  len = n;
  document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-checked', String(+c.dataset.len === n)));
}

document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => setLen(+c.dataset.len)));
$('undo-all').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'undo-batch', batch: $('undo-all').dataset.batch }));
$('to-setup').addEventListener('click', async () => {
  try { const { essayProfile: p } = await chrome.storage.local.get('essayProfile'); if (p) { $('e-author').value = p.author || ''; $('e-style').value = p.style || 'MLA'; $('e-instr').value = p.instructor || ''; $('e-course').value = p.course || ''; } } catch (e) {}
  setupOpen = true; $('e-prompt').focus(); render(); $('e-prompt').focus(); });
$('e-back').addEventListener('click', () => { setupOpen = false; render(); });
const ESSAY_KINDS = ['create_doc', 'open', 'group', 'close_tabs', 'start'];
async function submitEssay(consent) {
  const prompt = $('e-prompt').value.trim();
  const msg = {
    type: 'setup-essay', consent, prompt, task: $('e-task').value.trim(), sources: $('e-src').value,
    author: $('e-author').value.trim(), style: $('e-style').value, instructor: $('e-instr').value.trim(), course: $('e-course').value.trim(),
    startBlock: $('e-block').checked,
  };
  try { await chrome.storage.local.set({ essayProfile: { author: msg.author, style: msg.style, instructor: msg.instructor, course: msg.course } }); } catch (e) {}
  // Open the side panel first, straight from the click, so Chrome counts it as the user's own action.
  try { if (myWindowId != null) chrome.sidePanel.open({ windowId: myWindowId }).catch(() => {}); } catch (e) {}
  $('e-go').disabled = true; $('e-err').textContent = '';
  const r = await chrome.runtime.sendMessage(msg);
  $('e-go').disabled = false;
  if (r && r.needsConsent) { $('e-ask-text').textContent = r.text; $('e-ask').hidden = false; $('e-btns').hidden = true; return; }
  if (r && r.ok === false) { $('e-err').textContent = r.line || 'That did not work.'; return; }
  if (r && r.line) { $('e-err').textContent = r.line; return; } // doc failed, tabs are set up: keep the popup open so they read why
  window.close();
}
$('e-go').addEventListener('click', async () => {
  if ($('e-prompt').value.trim().length < 20) { $('e-err').textContent = 'Paste the prompt or rubric first. A sentence or two is enough.'; return; }
  const { consent } = await chrome.storage.local.get('consent');
  const allSaid = ESSAY_KINDS.every((k) => consent && consent[k] === 'always');
  submitEssay(allSaid ? 'always' : undefined);
});
$('e-yes').addEventListener('click', () => { $('e-ask').hidden = true; $('e-btns').hidden = false; submitEssay('once'); });
$('e-always').addEventListener('click', () => { $('e-ask').hidden = true; $('e-btns').hidden = false; submitEssay('always'); });
$('e-no').addEventListener('click', () => { $('e-ask').hidden = true; $('e-btns').hidden = false; });
$('go').addEventListener('click', async () => {
  const task = $('task').value.trim();
  try { await chrome.storage.local.set({ lastTask: task, lastLen: len }); } catch (e) {}
  await chrome.runtime.sendMessage({ type: 'start', task, windowId: myWindowId ?? undefined, length: len });
  await read(); render();
});
$('task').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('go').click(); });
$('pause').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: state.block?.paused ? 'resume' : 'pause' });
});
$('end').addEventListener('click', async () => { await chrome.runtime.sendMessage({ type: 'end' }); });
$('chatkey').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌃⌘B' : 'Alt+Space';
$('openapp').addEventListener('click', (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL('app/app.html') }); window.close(); });
$('chat').addEventListener('click', async (e) => { e.preventDefault(); await chrome.runtime.sendMessage({ type: 'open-chat' }); window.close(); });
$('settings').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
chrome.storage.onChanged.addListener(async () => { await read(); render(); });

(async () => {
  const saved = await chrome.storage.local.get(['lastTask', 'lastLen']);
  if (saved.lastTask) $('task').value = saved.lastTask;
  setLen(LENGTHS.includes(saved.lastLen) ? saved.lastLen : 25);
  try { myWindowId = (await chrome.windows.getCurrent()).id; } catch (e) {}
  await read(); render();
  setInterval(render, 1000);
  if (!state.block) $('task').focus();
})();
