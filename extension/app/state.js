// Shared state and helpers for the app's views. One snapshot from the background, refreshed every second;
// the full history (activity, stats, log, recaps) every few seconds. Nothing here talks to the network.
import { DEFAULT_SETTINGS } from '../lib/core.js';
import { DEFAULT as DEFAULT_PLAN, isPro, UPGRADE_URL } from '../lib/plan.js';

export const $ = (id) => document.getElementById(id);
export const store = chrome.storage.local;
export const send = (m) => new Promise((r) => { try { chrome.runtime.sendMessage(m, (x) => r(chrome.runtime.lastError ? null : x)); } catch (e) { r(null); } });
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
export const short = (ms) => { const m = Math.round((ms || 0) / 60000); if (m < 60) return `${m}m`; const h = Math.floor(m / 60); return `${h}h ${m % 60}m`; };
export const timeOf = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export const S = { snap: null, snapAt: 0, activity: {}, stats: {}, days: [], log: [], settings: { ...DEFAULT_SETTINGS }, recaps: [], memoryNotes: [], hiddenNotes: [], siteCats: {}, plan: DEFAULT_PLAN, ready: false };

export async function loadAll() {
  const r = await send({ type: 'snapshot', full: true });
  if (r && r.ok) Object.assign(S, { snap: r.snap, snapAt: Date.now(), activity: r.activity || {}, stats: r.stats || {}, days: r.days || [], log: r.log || [], next: r.next || null });
  const d = await store.get(['settings', 'recaps', 'memoryNotes', 'hiddenNotes', 'siteCats', 'onboarded', 'plan']);
  Object.assign(S, { settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) }, recaps: d.recaps || [], memoryNotes: d.memoryNotes || [], hiddenNotes: d.hiddenNotes || [], siteCats: d.siteCats || {}, onboarded: !!d.onboarded, plan: (d.plan && d.plan.plan) ? d.plan : DEFAULT_PLAN, ready: true });
}
export async function tickSnap() {
  const r = await send({ type: 'snapshot' });
  if (r && r.ok) { S.snap = r.snap; S.snapAt = Date.now(); }
}
export async function saveSettings(patch) { S.settings = { ...S.settings, ...patch }; await store.set({ settings: S.settings }); }

/** What the block's clock shows: time left, or time so far on a stopwatch. */
export const blockMs = (b) => { const el = b.paused ? 0 : Date.now() - S.snapAt; return b.stopwatch ? b.ranMs + el : Math.max(0, b.leftMs - el); };

// live numbers between snapshots
export function live() {
  const s = S.snap; if (!s) return null;
  const el = s.idle ? 0 : Date.now() - S.snapAt;
  const b = s.block, running = !!(b && !b.paused);
  return {
    locked: s.lockedMs + (running ? el : 0), off: s.offMs + (s.off ? el : 0), open: s.openMs + el, active: s.activeMs,
    left: b ? (b.paused ? b.leftMs : Math.max(0, b.leftMs - (Date.now() - S.snapAt))) : 0,
  };
}

export function toast(text, action) {
  const t = $('toast');
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button class="btn sm">${esc(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').addEventListener('click', async () => { t.classList.remove('show'); await action.run(); });
  t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), action ? 6000 : 2200);
}

export const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Up late.' : h < 12 ? 'Morning.' : h < 18 ? 'Afternoon.' : 'Evening.'; };

let spriteMod = null; // one promise, so two early callers don't race the manifest load
export async function sprite(moment, size) {
  try { if (!spriteMod) spriteMod = import(chrome.runtime.getURL('bodi/bodi.js')).then(async (m) => { await m.ready; return m; }); return (await spriteMod).bodiHTML(moment, { size }); } catch (e) { return ''; }
}

export function download(name, data, type) {
  const a = document.createElement('a'); a.href = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function startBlock({ task, length }) {
  let windowId; try { windowId = (await chrome.windows.getCurrent()).id; } catch (e) {}
  await send({ type: 'start', task, length, windowId });
  await tickSnap();
}

// Free or Pro (lib/plan.js). pro() is true on a trial, Founding, Lifetime and for pilot testers too.
export const pro = () => isPro(S.plan);
export const PRO_CHIP = '<span class="pro-chip">Pro</span>';
// A locked card in Bodi's voice, with the way to Pro.
export const proLock = (title, body) => `<div class="pro-lock"><span class="pro-chip">Pro</span><h3>${esc(title)}</h3><p>${esc(body)}</p><a class="btn sm pri" href="${UPGRADE_URL}" target="_blank" rel="noopener" data-upgrade>See Pro</a></div>`;

// Where a block's time went: one bar and its key.
const SPLIT = [['working', 'Working', '#0E1B2E'], ['distracted', 'Distracted', '#F2A33A'], ['idle', 'Idle', '#8FA3BC'], ['away', 'Away', '#D3DEEA']];
export function focusSplit(focus) {
  const rows = SPLIT.map(([k, label, c]) => ({ label, c, ms: (focus && focus[k]) || 0 })).filter((x) => x.ms > 0), total = rows.reduce((n, x) => n + x.ms, 0) || 1;
  return `<div class="catbar">${rows.map((x) => `<i style="width:${(x.ms / total) * 100}%;background:${x.c}"></i>`).join('')}</div><div class="cl">${rows.map((x) => `<span style="--c:${x.c}">${x.label} ${x.ms < 60000 ? `${Math.round(x.ms / 1000)}s` : short(x.ms)}</span>`).join('')}</div>`;
}
