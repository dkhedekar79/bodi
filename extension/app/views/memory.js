// Memory: Bodi's notes on you. What he worked out from your data (with how he knows it), and notes you
// write yourself. You can hide anything he learned and edit or delete anything you wrote. Your notes go to
// chat as context, capped at 2,000 characters; the learned ones never leave this device.
import { $, S, esc, store, loadAll, saveSettings, toast, pro, proLock } from '../state.js';
import { FREE_LEARNED_SHOWN } from '../../lib/plan.js';
import { learnedNotes } from '../../lib/insights.js';
import { cleanList } from '../../lib/core.js';
import { icon } from '../../shared/icons.js';
import { track } from '../../lib/track.js';

const KIND_ICON = { time: 'sun', drift: 'moon', trap: 'bolt', blocks: 'focus' };
const newId = () => Math.random().toString(36).slice(2, 10);

export async function render(root) {
  const learned = learnedNotes({ activity: S.activity, stats: S.stats, recaps: S.recaps, blocklist: S.settings.blocklist || [] }).filter((n) => !S.hiddenNotes.includes(n.id));
  const mine = S.memoryNotes;
  // Free sees the first thing he noticed; the rest stay blurred until Pro. The hook grows the longer you use him.
  const open = pro() ? learned.length : FREE_LEARNED_SHOWN;
  const locked = Math.max(0, learned.length - open);
  const used = mine.map((n) => n.text).join('\n').length;
  root.innerHTML = `
  <header class="vh"><div><span class="eyebrow">Memory</span><h1>Bodi's notes on you.</h1><p>He keeps score so you don't have to. Everything here is about how you work, how he knows it, and what he does with it. Change or delete anything.</p></div></header>
  <div class="grid g-main">
    <div class="stack">
      <div class="card"><div class="card-h"><span class="label">What I've noticed</span><span class="hint">${learned.length ? 'Plain math on your own data. Never sent anywhere.' : ''}</span></div>
        <div class="grid" style="gap:10px" id="m-learned">${learned.map((n, i) => i >= open ? `<div class="note locked" aria-hidden="true"><span class="ic">${icon(KIND_ICON[n.kind] || 'sparkle')}</span><h3>${esc(n.title.replace(/[A-Za-z0-9]/g, 'x'))}</h3><div class="acts"></div><p>${esc(n.detail.replace(/[A-Za-z0-9]/g, 'x'))}</p><small>${esc(n.source)}</small></div>` : `<div class="note" data-id="${esc(n.id)}"><span class="ic ${n.kind === 'drift' ? 'drift' : n.kind === 'trap' ? 'trap' : ''}">${icon(KIND_ICON[n.kind] || 'sparkle')}</span><h3>${esc(n.title)}</h3><div class="acts">${n.kind === 'trap' && !n.listed ? `<button class="btn sm" data-block="${esc(n.site)}">${icon('shield', 14)}Block it</button>` : ''}<button class="ibtn" data-hide aria-label="Hide this">${icon('x')}</button></div><p>${esc(n.detail)}</p><small>${esc(n.source)}</small></div>`).join('') || '<div class="empty">Nothing yet. Give me a few days and a few blocks, and I\'ll start noticing things about how you work.</div>'}</div>
        ${locked ? `<div style="margin-top:12px">${proLock(`I've noticed ${locked} more ${locked === 1 ? 'thing' : 'things'} about you.`, 'Your best hour, your traps, which length you actually finish. Pro shows you all of it and I use it to push you the right way.')}</div>` : ''}
        ${S.hiddenNotes.length ? `<button class="btn sm ghost" id="m-unhide" style="margin-top:12px">Show ${S.hiddenNotes.length} hidden</button>` : ''}
      </div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-h"><span class="label">What you told me</span><span class="hint num">${used}/2000</span></div>
        <form id="m-add" class="grid" style="gap:10px"><textarea id="m-new" class="field" rows="3" maxlength="300" placeholder="I'm doing a history degree. Deadlines are usually Fridays. Tough love works better on me than jokes."></textarea><div class="row"><button class="btn pri sm" type="submit">${icon('plus', 14)}Remember this</button><span class="hint">Chat uses these so you don't repeat yourself.</span></div></form>
        <div class="grid" style="gap:10px;margin-top:16px" id="m-mine">${mine.map((n) => `<div class="note" data-id="${esc(n.id)}"><span class="ic mine">${icon('memory')}</span><h3 style="font:500 14.5px/1.45 var(--sans)">${esc(n.text)}</h3><div class="acts"><button class="ibtn" data-edit aria-label="Edit">${icon('edit')}</button><button class="ibtn" data-del aria-label="Delete">${icon('trash')}</button></div><small>Added ${new Date(n.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}</small></div>`).join('')}</div>
      </div>
      <div class="card"><span class="label">What leaves this device</span><p class="hint">Only the notes you write here, and only when you chat with Bodi. Your site times, blocks and the notes above stay in this browser.</p></div>
    </div>
  </div>`;
  bind(root);
}

async function saveMine(list) { S.memoryNotes = list; await store.set({ memoryNotes: list }); }

function bind(root) {
  $('m-add').addEventListener('submit', async (e) => {
    e.preventDefault(); const t = $('m-new').value.trim(); if (!t) return;
    const total = S.memoryNotes.map((n) => n.text).join('\n').length + t.length;
    if (total > 2000) return toast("That's more than I can carry. Trim an older note first.");
    await saveMine([{ id: newId(), text: t, at: Date.now() }, ...S.memoryNotes]); track('memory_edit', { action: 'add' }); toast('Got it. I\'ll remember.'); render(root);
  });
  $('m-mine').addEventListener('click', async (e) => {
    const card = e.target.closest('[data-id]'); if (!card) return; const id = card.dataset.id;
    if (e.target.closest('[data-del]')) { await saveMine(S.memoryNotes.filter((n) => n.id !== id)); track('memory_edit', { action: 'delete' }); return render(root); }
    if (e.target.closest('[data-edit]')) {
      const n = S.memoryNotes.find((x) => x.id === id); const h = card.querySelector('h3');
      h.outerHTML = `<div style="display:grid;gap:8px"><textarea class="field" rows="3" maxlength="300">${esc(n.text)}</textarea><div class="row"><button class="btn sm pri" data-save>Save</button><button class="btn sm ghost" data-cancel>Cancel</button></div></div>`;
      card.querySelector('textarea').focus(); return;
    }
    if (e.target.closest('[data-save]')) { const t = card.querySelector('textarea').value.trim(); await saveMine(S.memoryNotes.map((n) => (n.id === id ? { ...n, text: t } : n)).filter((n) => n.text)); track('memory_edit', { action: 'edit' }); return render(root); }
    if (e.target.closest('[data-cancel]')) render(root);
  });
  $('m-learned').addEventListener('click', async (e) => {
    const card = e.target.closest('[data-id]'); if (!card) return;
    const blk = e.target.closest('[data-block]');
    if (blk) { await saveSettings({ blocklist: cleanList([...(S.settings.blocklist || []), blk.dataset.block]) }); toast(`${blk.dataset.block} is on your block list.`); return render(root); }
    if (e.target.closest('[data-hide]')) { S.hiddenNotes = [...S.hiddenNotes, card.dataset.id]; await store.set({ hiddenNotes: S.hiddenNotes }); track('memory_edit', { action: 'hide' }); render(root); }
  });
  if ($('m-unhide')) $('m-unhide').addEventListener('click', async () => { S.hiddenNotes = []; await store.set({ hiddenNotes: [] }); render(root); });
}
export async function refresh() {}
