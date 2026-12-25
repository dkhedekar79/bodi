// Focus: the block, full screen. A timer ring over the night scene, the task, pause and end,
// drifts this block, and everything Bodi closed with an undo. With no block running, a quick start.
import { $, S, esc, send, clock, short, timeOf, tickSnap, loadAll, startBlock, toast } from '../state.js';
import { icon } from '../../shared/icons.js';

const R = 170, C = 2 * Math.PI * R;
const LINES = [
  'Just this. Nothing else needs you right now.',
  "I've got the tabs. You've got the work.",
  'Small steps count. Keep going.',
  "If you drift, I'll bring you back. No drama.",
  'One sentence at a time.',
];

function blockLog() {
  const b = S.snap && S.snap.block; if (!b) return [];
  return S.log.filter((e) => e.blockAt === b.startedAt);
}

function idle(root) {
  const last = S.recaps[0];
  root.innerHTML = `<section class="stage"><div class="stage-in">
    <span class="eyebrow">Focus</span>
    <h1 class="recap-h">Nothing running.</h1>
    <p class="focus-say">Start a block and this page becomes your timer.</p>
    <div class="card idle-card">
      <input id="f-task" class="field" style="height:52px;font-size:16px" maxlength="60" placeholder="What are you getting done?" value="${esc(last && !last.completed ? last.task : '')}">
      <div class="row" style="margin-top:12px">${[25, 45, 90].map((n) => `<button class="btn ${n === 25 ? 'pri' : ''}" data-go="${n}">${icon('play', 14)}${n} min</button>`).join('')}<span class="sp"></span><a class="btn ghost" href="#home">Back home</a></div>
    </div>
  </div></section>`;
  root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', async () => { await startBlock({ task: $('f-task').value.trim(), length: +b.dataset.go }); render(root); }));
}

export async function render(root) {
  const b = S.snap && S.snap.block;
  if (!b) return idle(root);
  root.innerHTML = `<section class="stage"><div class="stage-in">
    <span class="eyebrow" id="f-state">Locked in</span>
    <div class="ring"><svg viewBox="0 0 380 380"><circle class="track" cx="190" cy="190" r="${R}"/><circle class="prog" id="f-prog" cx="190" cy="190" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg>
      <div class="ring-c"><span class="t" id="f-left">0:00</span><span class="k" id="f-of"></span></div></div>
    <h2 class="focus-task">${esc(b.task)}</h2>
    <p class="focus-say" id="f-say">${LINES[Math.floor((b.startedAt / 1000) % LINES.length)]}</p>
    <div class="row" style="justify-content:center"><button class="btn lg" id="f-pause"></button><button class="btn lg ghost" id="f-end">${icon('stop')}End block</button></div>
    <div class="focus-stats"><div><b id="f-quality">–</b><span>focus quality</span></div><div><b id="f-drifts">0</b><span>drifts</span></div><div><b id="f-off">0m</b><span>off task</span></div><div><b id="f-closed">0</b><span>tabs closed</span></div><div><b id="f-next"></b><span id="f-next-l">if you drift again</span></div></div>
    <div class="card focus-log" id="f-logc" hidden><div class="card-h"><span class="label">What I did this block</span></div><ul class="list" id="f-log"></ul></div>
  </div></section>`;
  $('f-pause').addEventListener('click', async () => { await send({ type: S.snap.block.paused ? 'resume' : 'pause' }); await tickSnap(); tick(root); });
  $('f-end').addEventListener('click', async () => {
    if (!confirm('End this block early? It still counts toward your time.')) return;
    await send({ type: 'end' }); await loadAll(); location.hash = 'recap';
  });
  $('f-log').addEventListener('click', async (e) => { const u = e.target.closest('[data-undo]'); if (!u) return; await send({ type: 'undo', id: u.dataset.undo }); await loadAll(); paintLog(); toast('Brought it back.'); });
  paintLog(); tick(root);
}

function paintLog() {
  const rows = blockLog();
  $('f-logc').hidden = !rows.length;
  $('f-closed').textContent = rows.filter((e) => e.type === 'closed' || e.type === 'blocked').length;
  $('f-log').innerHTML = rows.slice(0, 6).map((e) => `<li class="item ${e.undone ? 'faded' : ''}"><div class="grow"><b>${esc(e.title || e.host || '')}</b><small>${e.type === 'closed' ? 'Closed' : e.type === 'action' ? esc((e.tool || '').replace(/_/g, ' ')) : 'Blocked'} · ${timeOf(e.ts)}</small></div>${e.undone ? '' : `<button class="btn sm" data-undo="${esc(e.id)}">${icon('undo', 14)}Undo</button>`}</li>`).join('');
}

export function tick(root) {
  const b = S.snap && S.snap.block;
  if (!$('f-left')) return;
  if (!b) return;
  const left = b.paused ? b.leftMs : Math.max(0, b.leftMs - (Date.now() - S.snapAt));
  const total = (b.length || 25) * 60000;
  $('f-left').textContent = clock(left);
  $('f-of').textContent = `of ${b.length} min`;
  $('f-next').textContent = b.locked ? 'Locked' : { nudge: 'I nudge', redirect: 'I close it', lock: 'I lock it' }[b.next];
  $('f-next-l').textContent = b.locked ? 'until the block ends' : b.drifts ? 'if you drift again' : 'if you drift';
  $('f-prog').style.strokeDashoffset = String(C * (1 - left / total));
  $('f-state').textContent = b.paused ? 'Paused' : 'Locked in';
  $('f-pause').innerHTML = b.paused ? `${icon('play')}Resume` : `${icon('pause')}Pause`;
  $('f-quality').textContent = b.quality == null ? '–' : `${b.quality}%`;
  $('f-drifts').textContent = b.drifts || 0;
  $('f-off').textContent = short(b.offMs || 0);
  document.title = `${clock(left)} · ${b.task} · Bodi`;
}
export function refresh() { if ($('f-log')) paintLog(); }
export function leave() { document.title = 'Bodi'; }
