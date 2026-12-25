// Home: Bodi's line for right now, the Lock-in composer, today's list, live numbers, what's next.
import { $, S, esc, send, short, clock, greet, live, sprite, tickSnap, startBlock, toast, pro } from '../state.js';
import { dayKey } from '../../lib/core.js';
import { nextSchedule, recapLine } from '../../lib/insights.js';
import { pushLimit } from '../../lib/focus.js';
import { icon } from '../../shared/icons.js';

let len = 0;
const DRIFT = { nudge: 'I tell you, and you decide', redirect: 'I nudge you, then close the tab', lock: 'I nudge you, then close the tab, then lock the sites' };

function bodiLine() {
  const s = S.snap, tasks = (s && s.tasks) || [];
  const left = tasks.filter((t) => !t.done);
  if (s && s.off) return "You're off task. Pick one thing and give it 25 minutes.";
  if (left.length) return `${left.length} ${left.length === 1 ? 'thing' : 'things'} on the list. Start with "${left[0].text}". I'll set it up.`;
  if (tasks.length) return 'Everything on the list is done. Proud of you.';
  const last = S.recaps[0];
  if (last && dayKey(last.endedAt) === dayKey(Date.now())) return recapLine(last);
  return 'What needs to get done today? Tell me and I\'ll keep you on it.';
}

function suggestLen() {
  // what sticks: the length you finish most, else 25
  const by = {};
  for (const r of S.recaps.slice(0, 30)) { const e = by[r.length] || (by[r.length] = { n: 0, d: 0 }); e.n++; if (r.completed) e.d++; }
  const best = Object.entries(by).filter(([, v]) => v.n >= 2).sort((a, b) => b[1].d / b[1].n - a[1].d / a[1].n)[0];
  return best && [25, 45, 90].includes(+best[0]) ? +best[0] : 25;
}

function tiles() {
  const L = live(), s = S.snap; if (!L || !s) return '';
  const t = (k, v, sub, cls = '') => `<div class="tile ${cls}"><span class="k">${k}</span><span class="v">${v}</span><span class="s">${sub}</span></div>`;
  return t('Locked in', short(L.locked), `${s.blocksDone} ${s.blocksDone === 1 ? 'block' : 'blocks'} finished`, 'accent')
    + t('Off task', short(L.off), `${s.drifts} ${s.drifts === 1 ? 'drift' : 'drifts'} caught`)
    + t('Really working', short(L.active), 'clicking, typing, scrolling')
    + t('Streak', `${s.streak}`, s.streak === 1 ? 'day in a row' : 'days in a row');
}

function taskRows() {
  const tasks = (S.snap && S.snap.tasks) || [];
  if (!tasks.length) return '<div class="empty">Nothing yet. Add what you need to get done today, or wait for Bodi to ask.</div>';
  return `<ul class="list">${tasks.map((t) => `<li class="item ${t.done ? 'done' : ''}"><input type="checkbox" class="check" data-toggle="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="Done"><div class="grow"><b>${esc(t.text)}</b>${t.at ? `<small>${new Date(t.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>` : ''}</div>
    ${t.done ? '' : `<button class="btn sm" data-focus="${esc(t.text)}">${icon('play', 14)}Lock in</button><a class="btn sm ghost" href="#setup?task=${encodeURIComponent(t.text)}">Set me up</a>`}
    ${t.site ? '' : `<button class="ibtn" data-rm="${esc(t.id)}" aria-label="Remove">${icon('x')}</button>`}</li>`).join('')}</ul>`;
}

function topSites() {
  const day = S.activity[dayKey(Date.now())];
  const sites = Object.entries((day && day.sites) || {}).map(([h, v]) => ({ h, ms: v.ms })).sort((a, b) => b.ms - a.ms).slice(0, 5);
  if (!sites.length) return '<div class="empty">Nothing counted yet today.</div>';
  const max = sites[0].ms || 1;
  return `<ul class="bars">${sites.map((x) => `<li><span>${esc(x.h)}</span><span>${short(x.ms)}</span><i><b style="width:${Math.max(3, Math.round((x.ms / max) * 100))}%"></b></i></li>`).join('')}</ul>`;
}

function nextUp() {
  const n = nextSchedule(S.settings.schedules || []);
  const last = S.recaps[0];
  const rows = [];
  const c = S.next;
  if (c) rows.push(`<li class="item"><span class="ibtn" >${icon('calendar')}</span><div class="grow"><b>${esc(c.title)}</b><small>${new Date(c.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · ${esc(c.calendar)}${c.kind === 'work' ? ' · focus mode' : ''}</small></div></li>`);
  if (n) rows.push(`<li class="item"><span class="ibtn" >${icon('calendar')}</span><div class="grow"><b>${esc(n.s.task || 'Scheduled block')}</b><small>${new Date(n.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · ${n.s.length} min</small></div></li>`);
  if (last) rows.push(`<li class="item"><span class="ibtn" >${icon(last.completed ? 'check' : 'clock')}</span><div class="grow"><b>${esc(last.task)}</b><small>Last block · ${short(last.focusMs)} focused · ${last.drifts} ${last.drifts === 1 ? 'drift' : 'drifts'}</small></div><a class="btn sm ghost" href="#recap?id=${esc(last.id)}">Recap</a></li>`);
  if (!rows.length) return '<div class="empty">No scheduled blocks. <a href="#rules?tab=schedule">Schedule one</a> and it starts by itself.</div>';
  return `<ul class="list">${rows.join('')}</ul>`;
}

export async function render(root) {
  const s = S.snap;
  if (!len) len = suggestLen();
  root.innerHTML = `
  <section class="sky"><div class="bodi" id="h-bodi"></div><span class="eyebrow">${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span><h1>${greet()}</h1><p class="say" id="h-say">${esc(bodiLine())}</p></section>
  <div class="grid g-main">
    <div class="stack">
      <div class="card composer" id="composer">
        <div class="card-h"><span class="label">Lock in</span>${s && s.block ? `<a class="btn sm pri" href="#focus">${icon('focus', 14)}Back to your block · <span id="h-left" class="num"></span></a>` : ''}</div>
        <input id="h-task" class="field big" maxlength="60" placeholder="What are you getting done?" autocomplete="off" ${s && s.block ? 'disabled' : ''}>
        <div class="opts">
          <div class="seg" role="radiogroup" aria-label="Length" id="h-lens">${[25, 45, 90].map((n) => `<button role="radio" data-len="${n}" aria-checked="${len === n}">${n} min</button>`).join('')}</div>
          <input id="h-custom" class="field custom-len num" type="number" min="5" max="180" placeholder="Custom" aria-label="Custom minutes" value="${[25, 45, 90].includes(len) ? '' : len}">
          <span class="sp"></span>
          <button id="h-go" class="btn pri lg" ${s && s.block ? 'disabled' : ''}>${icon('play')}Lock in</button>
        </div>
        <p class="mode-l" style="margin-top:14px">When you drift: ${DRIFT[pro() ? pushLimit(S.settings) : 'nudge']}. <a href="#rules">Change</a>. Bodi watches this whole window.</p>
      </div>
      <div class="card">
        <div class="card-h"><span class="label">Today's list</span><span class="hint" id="h-count"></span></div>
        <div id="h-tasks">${taskRows()}</div>
        <form id="h-add" class="row" style="margin-top:12px"><input id="h-new" class="field" placeholder="launch post, fix the login bug, reply to Sam" maxlength="300" autocomplete="off" style="flex:1"><button class="btn" type="submit">${icon('plus', 15)}Add</button></form>
      </div>
    </div>
    <div class="stack">
      <div class="grid g2" id="h-tiles">${tiles()}</div>
      <div class="card"><div class="card-h"><span class="label">Next up</span></div>${nextUp()}</div>
      <div class="card"><div class="card-h"><span class="label">Where today went</span><a class="btn sm ghost" href="#insights">All insights</a></div><div id="h-top">${topSites()}</div></div>
    </div>
  </div>`;
  sprite(s && s.off ? 'off-task' : 'hello', 120).then((h) => { const el = root.querySelector('#h-bodi'); if (el) el.innerHTML = h; });
  bind(root);
  tick(root);
}

function bind(root) {
  root.querySelectorAll('#h-lens button').forEach((b) => b.addEventListener('click', () => { len = +b.dataset.len; $('h-custom').value = ''; root.querySelectorAll('#h-lens button').forEach((x) => x.setAttribute('aria-checked', String(x === b))); }));
  $('h-custom').addEventListener('input', () => { const n = +$('h-custom').value; if (n) { len = Math.min(180, Math.max(5, n)); root.querySelectorAll('#h-lens button').forEach((x) => x.setAttribute('aria-checked', 'false')); } });
  const go = async (task) => { await startBlock({ task: task ?? $('h-task').value.trim(), length: len }); location.hash = 'focus'; };
  $('h-go').addEventListener('click', () => go());
  $('h-task').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('h-add').addEventListener('submit', async (e) => { e.preventDefault(); const t = $('h-new').value.trim(); if (!t) return; await send({ type: 'today-add', text: t }); $('h-new').value = ''; await tickSnap(); paintTasks(root); $('h-new').focus(); });
  $('h-tasks').addEventListener('click', async (e) => {
    const f = e.target.closest('[data-focus]'); if (f) { if (S.snap.block) return toast('Finish this block first.'); return go(f.dataset.focus); }
    const rm = e.target.closest('[data-rm]'); if (rm) { await send({ type: 'today-remove', id: rm.dataset.rm }); await tickSnap(); paintTasks(root); }
  });
  $('h-tasks').addEventListener('change', async (e) => { const t = e.target.closest('[data-toggle]'); if (!t) return; await send({ type: 'today-toggle', id: t.dataset.toggle }); await tickSnap(); paintTasks(root); });
}

function paintTasks(root) {
  $('h-tasks').innerHTML = taskRows();
  const tasks = (S.snap && S.snap.tasks) || [];
  $('h-count').textContent = tasks.length ? `${tasks.filter((t) => t.done).length} of ${tasks.length} done` : '';
  $('h-say').textContent = bodiLine();
}

export function tick(root) {
  if (!$('h-tiles')) return;
  $('h-tiles').innerHTML = tiles();
  const L = live(); if ($('h-left') && L) $('h-left').textContent = clock(L.left);
  const tasks = (S.snap && S.snap.tasks) || [];
  $('h-count').textContent = tasks.length ? `${tasks.filter((t) => t.done).length} of ${tasks.length} done` : '';
}
export function refresh(root) { if ($('h-top')) $('h-top').innerHTML = topSites(); }
