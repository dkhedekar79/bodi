// Recap: what just happened, in four numbers and one line from Bodi. Then the next move.
import { $, S, esc, short, sprite, startBlock, send, focusSplit } from '../state.js';
import { recapLine } from '../../lib/insights.js';
import { icon } from '../../shared/icons.js';
import { track } from '../../lib/track.js';

export async function render(root, params) {
  const id = params.get('id');
  const r = (id && S.recaps.find((x) => x.id === id)) || S.recaps[0];
  if (!r) { root.innerHTML = `<section class="stage dawn"><div class="stage-in"><h1 class="recap-h">No blocks yet.</h1><p class="focus-say">Finish one and the recap shows up here.</p><a class="btn pri lg" href="#home">Lock in</a></div></section>`; return; }
  track('recap_view', { completed: !!r.completed });
  const tile = (k, v) => `<div class="tile"><span class="k">${k}</span><span class="v">${v}</span></div>`;
  root.innerHTML = `<section class="stage dawn"><div class="stage-in">
    <div class="recap-bodi" id="r-bodi"></div>
    <span class="eyebrow">${r.completed ? 'Block done' : 'Block ended'} · ${new Date(r.endedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span>
    <h1 class="recap-h">${r.completed ? 'Nice work.' : 'That still counts.'}</h1>
    <p class="focus-say" style="font-size:18px">${esc(r.task)}. ${esc(recapLine(r))}</p>
    <div class="recap-num">${tile('Focused', short(r.focusMs))}${r.quality != null ? tile('Focus quality', `${r.quality}%`) : ''}${tile('Drifts', r.drifts)}${tile('Tabs closed', r.closed)}${tile('Streak', `${r.streak}d`)}</div>
    ${r.quality != null ? `<div class="focus-split">${focusSplit(r.focus)}</div>` : ''}
    <div class="row" style="justify-content:center;margin-top:8px">
      <button class="btn pri lg" id="r-again">${icon('play')}Another ${r.length} min</button>
      <button class="btn lg" id="r-break">${icon('clock')}Take 5</button>
      <a class="btn lg ghost" href="#home">Done for now</a>
    </div>
  </div></section>`;
  sprite(r.completed ? 'block-done' : 'rough-day', 130).then((h) => { const el = $('r-bodi'); if (el) el.innerHTML = h; });
  $('r-again').addEventListener('click', async () => { await startBlock({ task: r.task === 'your work' ? '' : r.task, length: r.length }); location.hash = 'focus'; });
  $('r-break').addEventListener('click', async () => {
    $('r-break').disabled = true; let n = 5 * 60;
    const t = setInterval(() => { n--; $('r-break').textContent = `Break · ${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; if (n <= 0) { clearInterval(t); $('r-break').textContent = "Break's over. Ready?"; } }, 1000);
    root.addEventListener('leave', () => clearInterval(t), { once: true });
  });
}
export function leave() { document.getElementById('view').dispatchEvent(new Event('leave')); }
