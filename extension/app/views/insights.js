// Insights: the numbers, for people who like numbers. Today, 7 or 30 days. A weekly three-liner up top,
// a shareable streak card, and your data to export or delete. Counted on this device; nothing is uploaded.
import { $, S, esc, short, live, store, loadAll, download, toast, pro, PRO_CHIP, proLock, focusSplit } from '../state.js';
import { dayKey, emptyDay, focusQuality, siteCategory } from '../../lib/core.js';
import { weekly, lastDays, fmtMin } from '../../lib/insights.js';
import { icon } from '../../shared/icons.js';
import { fmtHMS } from '../../lib/focus.js';
import { track } from '../../lib/track.js';

let range = 7;
const CAT = { video: '#F0A59A', social: '#E59BC2', news: '#F4D58D', shopping: '#C9A4F0', games: '#F2B98B', music: '#8FE0B9', ai: '#8BE3F0', search: '#9BB4D6', mail: '#7FB6F0', dev: '#B7C3D6', learning: '#A6E3A1', work: '#8BE3F0', finance: '#D9C49B', other: '#6F7687' };
const recat = (h, c) => (c && c !== 'other' ? c : S.siteCats[h] || siteCategory('https://' + h));

function totals(days) {
  let open = 0, active = 0, locked = 0, off = 0, drifts = 0, blocks = 0, longest = 0;
  const focus = {}, sites = {}, cats = {}, tasks = {}, hours = Array.from({ length: 24 }, () => ({ ms: 0, locked: 0, off: 0 }));
  for (const d of days) {
    const a = S.activity[d], st = S.stats[d] || emptyDay();
    locked += st.locked || 0; off += st.off || 0; drifts += st.drifts || 0; blocks += st.finished || 0; longest = Math.max(longest, st.longest || 0);
    for (const [k, ms] of Object.entries(st.focus || {})) focus[k] = (focus[k] || 0) + ms;
    if (!a) continue;
    for (const [h, v] of Object.entries(a.sites || {})) { const c = recat(h, v.cat); const e = sites[h] || (sites[h] = { ms: 0, active: 0, clicks: 0, cat: c }); e.ms += v.ms; e.active += v.active || 0; e.clicks += v.clicks || 0; open += v.ms; active += v.active || 0; cats[c] = (cats[c] || 0) + v.ms; }
    for (const [t, ms] of Object.entries(a.tasks || {})) tasks[t] = (tasks[t] || 0) + ms;
    for (const [h, v] of Object.entries(a.hours || {})) { const x = hours[+h]; x.ms += v.ms; x.locked += v.locked; x.off += v.off; }
  }
  if (range === 1) { const L = live(); if (L) { open = L.open; locked = L.locked; off = L.off; active = L.active; } }
  return { open, active, locked, off, drifts, blocks, longest, focus, sites, cats, tasks, hours };
}

export async function render(root) {
  if (!pro() && range > 7) range = 7; // 30 days is Pro
  const w = weekly({ activity: S.activity, stats: S.stats, recaps: S.recaps });
  root.innerHTML = `
  <header class="vh"><div><span class="eyebrow">Insights</span><h1>Where your time really goes.</h1><p>Counted to the second, kept on this device. Bodi reads these so you don't have to; they're here if you want them.</p></div>
    <div class="seg" role="tablist" id="i-range">${[[1, 'Today'], [7, '7 days'], [30, '30 days']].map(([n, l]) => `<button role="tab" data-r="${n}" aria-selected="${range === n}">${l}${n === 30 && !pro() ? PRO_CHIP : ''}</button>`).join('')}</div></header>
  <div class="grid g-main" style="margin-bottom:16px">
    <div class="stack">
      <div class="card"><div class="card-h"><span class="label">This week, in three lines</span><span class="hint">${w.blocks} ${w.blocks === 1 ? 'block' : 'blocks'}</span></div>
        ${pro() ? `<div class="three"><div><span>Win</span><p>${esc(w.win)}</p></div><div><span>Pattern</span><p>${esc(w.pattern)}</p></div><div><span>Change</span><p>${esc(w.change)}</p></div></div>` : proLock('Your week, in three lines', 'One win, one pattern, one thing to change. I write it every week on Pro.')}</div>
      <div class="grid g2" id="i-tiles"></div>
    </div>
    <div class="card"><div class="card-h"><span class="label">Your streak card</span><button class="btn sm" id="i-share">${icon('download', 14)}Download</button></div><canvas id="i-card" class="share-prev" width="1080" height="1350"></canvas></div>
  </div>
  <div class="card" style="margin-bottom:16px"><div class="card-h"><span class="label">Inside your blocks</span><span class="hint">Idle means no typing, clicking or scrolling for 90 seconds</span></div><div id="i-focus"></div></div>
  <div class="card" style="margin-bottom:16px"><div class="card-h"><span class="label" id="i-hours-t">By the hour</span><div class="legend"><span><i class="lk"></i>locked in</span><span><i class="of"></i>off task</span><span><i class="ot"></i>other</span></div></div><div class="hours" id="i-hours"></div></div>
  <div class="card" id="i-trend-c" style="margin-bottom:16px"><div class="card-h"><span class="label">Day by day</span></div><div class="trend" id="i-trend"></div></div>
  <div class="grid g-main" style="margin-bottom:16px">
    <div class="card"><div class="card-h"><span class="label">Sites</span></div><table class="tbl" id="i-sites"></table></div>
    <div class="stack"><div class="card"><div class="card-h"><span class="label">By kind of site</span></div><div id="i-cats"></div></div><div class="card"><div class="card-h"><span class="label">Time per task</span></div><ul class="bars" id="i-tasks"></ul></div></div>
  </div>
  <div class="card"><div class="card-h"><div><span class="label">Your data</span><p class="hint">Everything here lives in this browser. Nothing is uploaded.</p></div><div class="row"><button class="btn sm" id="x-csv">${icon('download', 14)}CSV</button><button class="btn sm" id="x-json">${icon('download', 14)}JSON</button><button class="btn sm danger" id="x-wipe">${icon('trash', 14)}Delete my stats</button></div></div></div>`;
  root.querySelectorAll('#i-range button').forEach((b) => b.addEventListener('click', () => { if (+b.dataset.r === 30 && !pro()) return toast('30 days is on Pro. Free keeps your last 7.'); range = +b.dataset.r; root.querySelectorAll('#i-range button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); paint(); }));
  $('i-share').addEventListener('click', () => { download(`bodi-streak-${dayKey(Date.now())}.png`, $('i-card').toDataURL('image/png')); track('share_card', {}); toast('Saved. Post it, tag a friend.'); });
  $('x-json').addEventListener('click', () => download('bodi-data.json', JSON.stringify({ activity: S.activity, stats: S.stats, days: S.days, recaps: S.recaps }, null, 2), 'application/json'));
  $('x-csv').addEventListener('click', () => {
    const rows = [['day', 'site', 'kind', 'seconds', 'working_seconds', 'clicks', 'keys', 'scrolls']];
    for (const [d, a] of Object.entries(S.activity)) for (const [h, v] of Object.entries(a.sites)) rows.push([d, h, v.cat, Math.round(v.ms / 1000), Math.round((v.active || 0) / 1000), v.clicks || 0, v.keys || 0, v.scrolls || 0]);
    download('bodi-sites.csv', rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  });
  $('x-wipe').addEventListener('click', async () => { if (!confirm("Delete all your stats, activity and recaps from this browser? This can't be undone.")) return; await store.remove(['activity', 'stats', 'days', 'log', 'recaps', 'lastRecap']); await loadAll(); render(root); toast('Deleted.'); });
  paint();
  drawCard();
}

function paint() {
  const days = lastDays(range), t = totals(days);
  const quality = focusQuality(t.focus);
  const tile = (k, v, s, c = '') => `<div class="tile ${c}"><span class="k">${k}</span><span class="v">${v}</span><span class="s">${s}</span></div>`;
  const T = range === 1 ? fmtHMS : short; // today runs to the second, live
  $('i-tiles').innerHTML = tile('Locked in', T(t.locked), `${t.blocks} ${t.blocks === 1 ? 'block' : 'blocks'} finished`, 'accent') + tile('Off task', T(t.off), `${t.drifts} ${t.drifts === 1 ? 'drift' : 'drifts'}`) + tile('On the web', T(t.open), `${short(t.active)} really working`) + tile('Focus quality', quality == null ? '–' : `${quality}%`, t.longest ? `longest stretch ${short(t.longest)}` : 'real work in your blocks');
  $('i-focus').innerHTML = quality == null ? '<div class="empty">Run a block and I\'ll show how much of it was real work.</div>' : focusSplit(t.focus);
  $('i-hours-t').textContent = range === 1 ? 'By the hour, today' : `By the hour, last ${range} days`;
  const maxH = Math.max(1, ...t.hours.map((h) => h.ms));
  $('i-hours').innerHTML = t.hours.map((h, i) => `<div class="h" title="${i}:00 · ${short(h.ms)} (${short(h.locked)} locked in, ${short(h.off)} off task)"><div class="stack-b" style="height:${Math.round((h.ms / maxH) * 100)}%"><i class="lk" style="height:${h.ms ? (h.locked / h.ms) * 100 : 0}%"></i><i class="of" style="height:${h.ms ? (h.off / h.ms) * 100 : 0}%"></i><i class="ot" style="flex:1"></i></div><small>${i % 3 === 0 ? (i === 0 ? '12a' : i < 12 ? i + 'a' : i === 12 ? '12p' : i - 12 + 'p') : ''}</small></div>`).join('');
  $('i-trend-c').hidden = range === 1;
  if (range > 1) {
    const per = days.slice().reverse().map((d) => { const a = S.activity[d]; const ms = a ? Object.values(a.sites).reduce((n, v) => n + v.ms, 0) : 0; const st = S.stats[d] || emptyDay(); return { d, ms, off: st.off, locked: st.locked }; });
    const mx = Math.max(1, ...per.map((x) => x.ms));
    $('i-trend').innerHTML = per.map((x) => `<div class="d" title="${x.d} · ${short(x.ms)} · ${short(x.locked)} locked in"><div class="stack-b" style="height:${Math.round((x.ms / mx) * 100)}%"><i class="lk" style="height:${x.ms ? (x.locked / x.ms) * 100 : 0}%"></i><i class="of" style="height:${x.ms ? (x.off / x.ms) * 100 : 0}%"></i><i style="flex:1"></i></div></div>`).join('');
  }
  const rows = Object.entries(t.sites).sort((a, b) => b[1].ms - a[1].ms).slice(0, 15);
  $('i-sites').innerHTML = `<tr><th>Site</th><th>Kind</th><th>Time</th><th>Working</th></tr>` + (rows.map(([h, v]) => `<tr><td title="${esc(h)}">${esc(h)}</td><td><span class="tag" style="color:${CAT[v.cat] || CAT.other}">${esc(v.cat)}</span></td><td>${short(v.ms)}</td><td>${short(v.active)}</td></tr>`).join('') || '<tr><td colspan="4" class="hint">Nothing counted yet. Browse a little and it fills in.</td></tr>');
  const tc = Object.values(t.cats).reduce((a, b) => a + b, 0) || 1;
  const cs = Object.entries(t.cats).sort((a, b) => b[1] - a[1]);
  $('i-cats').innerHTML = cs.length ? `<div class="catbar">${cs.map(([c, ms]) => `<i style="width:${(ms / tc) * 100}%;background:${CAT[c] || CAT.other}"></i>`).join('')}</div><div class="cl">${cs.map(([c, ms]) => `<span style="--c:${CAT[c] || CAT.other}">${esc(c)} ${short(ms)}</span>`).join('')}</div>` : '<div class="empty">No data yet.</div>';
  const tr = Object.entries(t.tasks).sort((a, b) => b[1] - a[1]).slice(0, 6), mt = (tr[0] && tr[0][1]) || 1;
  $('i-tasks').innerHTML = tr.length ? tr.map(([n, ms]) => `<li><span>${esc(n)}</span><span>${short(ms)}</span><i><b style="width:${Math.max(3, (ms / mt) * 100)}%"></b></i></li>`).join('') : '<div class="empty">Time per task shows up once you lock in on something.</div>';
}

// A 4:5 card for stories and feeds: streak, this week's locked-in time, Bodi. Drawn locally, no upload.
async function drawCard() {
  const c = $('i-card'); if (!c) return; const g = c.getContext('2d'); const W = 1080, H = 1350;
  await document.fonts.load('400 100px "Young Serif"'); await document.fonts.load('500 30px "Compagnon"'); await document.fonts.load('500 30px "Mona Sans"');
  const bg = new Image(); bg.src = '../shared/scenes/hero-night.webp'; await bg.decode().catch(() => {});
  g.fillStyle = '#12161F'; g.fillRect(0, 0, W, H);
  if (bg.naturalWidth) { const s = H / bg.naturalHeight; const w = bg.naturalWidth * s; g.drawImage(bg, (W - w) / 2, 0, w, H); }
  const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, 'rgba(18,22,31,.35)'); grad.addColorStop(.5, 'rgba(18,22,31,.55)'); grad.addColorStop(1, 'rgba(18,22,31,.95)'); g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const streak = (S.snap && S.snap.streak) || 0, w = weekly({ activity: S.activity, stats: S.stats, recaps: S.recaps });
  g.fillStyle = '#8BE3F0'; g.font = '500 30px Compagnon'; g.fillText('MY FOCUS STREAK', 90, 150);
  g.fillStyle = '#F4F1EA'; g.font = '400 360px "Young Serif"'; 
  // Young Serif's figures hang below the line (3, 4, 5, 7 and 9 do), so sit the number on its real bottom edge.
  g.fillText(String(streak), 80, 530 - g.measureText(String(streak)).actualBoundingBoxDescent);
  g.font = '400 84px "Young Serif"'; g.fillText(streak === 1 ? 'day locked in.' : 'days locked in.', 90, 640);
  g.fillStyle = 'rgba(244,241,234,.75)'; g.font = '500 40px "Mona Sans"';
  g.fillText(`${fmtMin(w.locked)} focused this week`, 90, 1040); g.fillText(`${w.finished} ${w.finished === 1 ? 'block' : 'blocks'} finished`, 90, 1100);
  g.fillStyle = '#F4F1EA'; g.font = '400 64px "Young Serif"'; g.fillText('Bodi', 90, 1250);
  g.fillStyle = 'rgba(244,241,234,.6)'; g.font = '500 30px "Mona Sans"'; g.fillText('Got your back.', 260, 1246);
  try { const m = await import(chrome.runtime.getURL('bodi/bodi.js')); await m.ready; const url = m.bodiAsset('streak', { size: 360 }); if (url) { const im = new Image(); im.src = url; await im.decode(); const r = Math.min(380 / im.naturalWidth, 380 / im.naturalHeight); g.drawImage(im, W - 90 - im.naturalWidth * r, 830 - im.naturalHeight * r / 2, im.naturalWidth * r, im.naturalHeight * r); } } catch (e) {}
}

export function tick() { if (range === 1 && $('i-tiles')) paint(); }
export function refresh() { if ($('i-tiles')) paint(); }
