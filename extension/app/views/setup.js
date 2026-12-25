// Set up: tell Bodi the job, see the plan, say yes once, undo it all in one click.
// Three tabs: Anything (the planner), Essay (the MLA/APA recipe) and Recipes (how Bodi learned you like things).
import { $, S, esc, send, store, loadAll, toast, timeOf, pro, proLock } from '../state.js';
import { loadSetups, saveSetups, forget, edit } from '../../lib/setups.js';
import { icon } from '../../shared/icons.js';

let tab = 'any', plan = null;

const STEP = {
  create_file: (a) => [icon('doc', 16), `Make a ${({ doc: 'Google Doc', sheet: 'Google Sheet', slides: 'Google Slides' })[a.kind] || 'file'}: "${a.title}"`, a.starter ? 'with a starter checklist' : ''],
  open_tabs: (a) => [icon('tabs', 16), `Open ${a.urls.length} ${a.urls.length === 1 ? 'page' : 'pages'}${a.group_title ? ` in a group called "${a.group_title}"` : ''}`, a.urls.map((u) => { try { return new URL(u).hostname; } catch { return u; } }).join(', ')],
  group_tabs: (a) => [icon('tabs', 16), `Group your tabs about ${a.match.join(', ')} as "${a.title}"`, ''],
  close_tabs_except: (a) => [icon('x', 16), `Close the clutter, keeping ${a.keep.join(', ')}`, 'You can bring them all back'],
  block_sites: (a) => [icon('shield', 16), `Block ${a.sites.join(', ')} for ${a.minutes} minutes`, ''],
  start_block: (a) => [icon('focus', 16), `Start a ${a.minutes} minute block on ${a.task}`, ''],
};
const ASK_TEXT = { create_doc: 'making files in your Drive', open: 'opening tabs', group: 'grouping tabs', close_tabs: 'closing tabs', block: 'blocking sites', start: 'starting a block' };
const stepLine = (s) => (STEP[s.name] ? STEP[s.name](s.args || {})[1] : s.name);

export async function render(root, params) {
  const pre = params.get('task');
  if (pre) tab = 'any';
  if (params.get('tab')) tab = params.get('tab');
  root.innerHTML = `
  <header class="vh"><div><h1>Tell me the job. I'll get it ready.</h1><p>Docs made and formatted, the right pages open in a group, the clutter closed, a block started. You say yes once, and one click undoes all of it.</p></div></header>
  <div class="tabs" role="tablist">${[['any', 'Anything'], ['recipes', 'Recipes'], ['essay', 'Essay']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`).join('')}</div>
  <div id="s-body"></div>`;
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; root.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b))); paint(pre); }));
  await paint(pre);
}

async function paint(pre) {
  if (tab === 'essay') return essay();
  if (tab === 'recipes') return recipes();
  const list = await loadSetups(store);
  $('s-body').innerHTML = `<div class="grid g-main">
    <div class="stack">
      <div class="card">
        <span class="label">What are you getting done?</span>
        <textarea id="p-text" class="field" rows="3" maxlength="400" placeholder="write a launch post for my app&#10;compare five email tools&#10;get ready to fix the login bug&#10;prepare for my 3pm call">${esc(pre || '')}</textarea>
        ${list.length ? `<div class="row" style="margin-top:12px">${list.slice(0, 6).map((s) => `<button class="chip" data-title="${esc(s.title)}">${esc(s.title)}</button>`).join('')}</div>` : ''}
        <div class="row" style="margin-top:14px"><button id="p-go" class="btn pri">${icon('sparkle', 15)}Plan it</button><span id="p-state" class="hint" aria-live="polite"></span></div>
      </div>
      <div class="card" id="plan-card" hidden></div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-h"><span class="label">Recent setups</span></div><div id="recent"></div></div>
      <div class="card"><span class="label">How it works</span><ol class="steps" style="margin:0"><li><div>You say the job in plain words.<small>"investor update, due Friday"</small></div></li><li><div>I plan it and show you every step first.</div></li><li><div>Say yes once, or "just do it from now on".</div></li><li><div>Next time I remember how you like it.</div></li></ol></div>
    </div></div>`;
  $('s-body').querySelectorAll('[data-title]').forEach((b) => b.addEventListener('click', () => { const t = $('p-text'); if (!t.value.trim()) t.value = b.dataset.title + ' '; t.focus(); }));
  $('p-go').addEventListener('click', () => doPlan());
  recent();
  if (plan) showPlan();
}

function recent() {
  const batches = [];
  for (const e of S.log) if (e.batch && e.type === 'action' && !batches.includes(e.batch)) batches.push(e.batch);
  $('recent').innerHTML = batches.length ? `<ul class="list">${batches.slice(0, 5).map((b) => { const es = S.log.filter((x) => x.batch === b); const undone = es.every((x) => x.undone); return `<li class="item ${undone ? 'faded' : ''}"><div class="grow"><b>${esc(es.filter((x) => x.type === 'action').map((x) => x.title).join(' · '))}</b><small>${new Date(es[0].ts).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</small></div>${undone ? '<span class="tag">Undone</span>' : `<button class="btn sm" data-batch="${esc(b)}">${icon('undo', 14)}Undo all</button>`}</li>`; }).join('')}</ul>` : '<div class="empty">Nothing set up yet.</div>';
  $('recent').querySelectorAll('[data-batch]').forEach((b) => b.addEventListener('click', async () => { await send({ type: 'undo-batch', batch: b.dataset.batch }); await loadAll(); recent(); toast('Undone. Everything is back how it was.'); }));
}

function showPlan(opts = {}) {
  const p = plan, c = $('plan-card'); if (!c) return;
  const changed = p.feedbacks.length > 0;
  const asking = !!p.ask || !!opts.open || p.firstTime;
  c.hidden = false;
  c.innerHTML = `
    <div class="row"><span class="badge ${p.firstTime ? 'new' : ''}">${p.firstTime ? 'First time' : 'Your usual'}</span><span class="hint">${esc(p.firstTime ? (changed ? "I'll remember this next time." : "Tell me how you'd want it and I'll remember.") : (changed ? "I'll do it this way from now on." : 'Your usual way, with the details swapped.'))}</span></div>
    <p class="plan-say">${esc(p.say)}</p>
    <ol class="steps">${p.steps.map((s) => { const [ic, a, b] = STEP[s.name](s.args); return `<li><div>${esc(a)}${b ? `<small>${esc(b)}</small>` : ''}</div></li>`; }).join('')}</ol>
    ${asking ? `<div class="fl" style="margin-bottom:14px"><span>${esc(p.ask || (p.firstTime ? 'Anything you want different?' : 'What should be different? I will remember it.'))}</span><textarea id="plan-how" class="field" rows="2" maxlength="500" placeholder="e.g. always open my Linear board and the staging site"></textarea><div class="row"><button id="plan-redo" class="btn sm">Change the plan</button><span id="plan-redo-state" class="hint"></span></div></div>` : ''}
    ${p.unasked.length ? `<div class="ask">First time I'd be ${esc(p.unasked.map((k) => ASK_TEXT[k] || k).join(', '))}. Okay?</div>` : ''}
    <div class="row"><button id="plan-yes" class="btn pri">${icon('check', 15)}${p.unasked.length ? 'Yes, do it' : 'Do it'}</button>${p.unasked.length ? '<button id="plan-always" class="btn">Just do it from now on</button>' : ''}${asking ? '' : '<button id="plan-change" class="btn">Change something</button>'}<button id="plan-no" class="btn ghost">Not now</button></div>
    <p id="plan-out" class="hint" style="margin-top:12px" aria-live="polite"></p>`;
  $('plan-yes').addEventListener('click', () => run('once'));
  if ($('plan-always')) $('plan-always').addEventListener('click', () => run('always'));
  if ($('plan-change')) $('plan-change').addEventListener('click', () => { showPlan({ open: true }); $('plan-how').focus(); });
  if ($('plan-redo')) $('plan-redo').addEventListener('click', () => { const t = $('plan-how').value.trim(); if (!t) { $('plan-redo-state').textContent = 'Tell me what you would want first.'; return; } doPlan(t); });
  $('plan-no').addEventListener('click', () => { plan = null; c.hidden = true; });
  c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function doPlan(feedback = '') {
  const again = !!(feedback && plan);
  const text = again ? plan.text : $('p-text').value.trim();
  if (text.length < 3) { $('p-state').textContent = 'Tell me what you need to get done first.'; return; }
  const state = again ? $('plan-redo-state') : $('p-state');
  $('p-go').disabled = true; state.textContent = 'Thinking…';
  if (!again) $('plan-card').hidden = true;
  const r = await send({ type: 'plan-request', text, feedback, previous: again ? plan.steps : undefined });
  $('p-go').disabled = false;
  if (!r || !r.ok) { state.textContent = (r && r.line) || 'I could not reach my brain. Try again in a minute.'; return; }
  if (r.nothing) { state.textContent = r.reply || "Nothing to set up. I'll be here when you need me."; return; }
  state.textContent = '';
  const prev = again ? plan : null;
  plan = { text, steps: r.steps, unasked: r.unasked || [], say: r.reply, ask: r.ask || '', title: r.title || (prev && prev.title) || 'This kind of job', matchId: r.matched || (prev && prev.matchId) || '', firstTime: prev ? prev.firstTime : !r.matched, feedbacks: prev ? [...prev.feedbacks, feedback] : [] };
  showPlan();
}

async function run(consent) {
  if (!plan) return;
  $('plan-yes').disabled = true; $('plan-out').textContent = 'On it…';
  const learn = { matchId: plan.matchId, title: plan.title, request: plan.text, how: plan.feedbacks.join('. ') };
  const r = await send({ type: 'plan-run', steps: plan.steps, consent, task: plan.text.split('\n')[0].slice(0, 60), learn });
  $('plan-yes').disabled = false;
  if (!r || !r.ok) { $('plan-out').textContent = (r && r.line) || 'That did not work. Nothing was changed.'; return; }
  const memo = r.learned ? (r.learned.isNew ? ` I'll remember how you like "${r.learned.title}".` : ` I've updated how I do "${r.learned.title}".`) : '';
  $('plan-out').innerHTML = `${esc(r.results.join(' ') + memo)} <button class="btn sm" id="plan-undo">${icon('undo', 14)}Undo all of it</button>`;
  $('plan-undo').addEventListener('click', async () => { await send({ type: 'undo-batch', batch: r.batch }); $('plan-out').textContent = 'Undone.'; await loadAll(); recent(); });
  plan = null; await loadAll(); recent();
}

async function essay() {
  const { essayProfile: p = {} } = await store.get('essayProfile');
  $('s-body').innerHTML = `<div class="grid g-main"><div class="card">
    <h2 class="t">Essay, done properly</h2><p class="hint" style="margin-bottom:18px">A Google Doc with your header (MLA or APA), Times New Roman 12, double spacing and an outline inside. Your sources open in a tab group, the clutter closes, and a 45 minute block starts.</p>
    <div class="grid" style="gap:12px">
      <label class="fl"><span>Paste the prompt or rubric</span><textarea id="e-prompt" class="field" rows="5" placeholder="Discuss the main causes of inflation in the 2020s. 1200 words. Use three sources."></textarea></label>
      <div class="f2"><label class="fl"><span>Essay name (optional)</span><input id="e-task" class="field" maxlength="60" placeholder="Econ essay"></label><label class="fl"><span>Style</span><select id="e-style" class="field"><option ${p.style !== 'APA' ? 'selected' : ''}>MLA</option><option ${p.style === 'APA' ? 'selected' : ''}>APA</option></select></label></div>
      <div class="f2"><label class="fl"><span>Your name</span><input id="e-author" class="field" maxlength="60" value="${esc(p.author || '')}" placeholder="Maya Chen"></label><label class="fl"><span>Course</span><input id="e-course" class="field" maxlength="60" value="${esc(p.course || '')}" placeholder="ENGL 102"></label></div>
      <div class="f2"><label class="fl"><span>Instructor</span><input id="e-instr" class="field" maxlength="60" value="${esc(p.instructor || '')}" placeholder="Prof. Alvarez"></label><span></span></div>
      <label class="fl"><span>Source links, one per line</span><textarea id="e-src" class="field" rows="3" placeholder="https://"></textarea></label>
    </div>
    <div class="row" style="margin-top:16px"><button id="e-go" class="btn pri">${icon('doc', 15)}Set me up for this essay</button><span id="e-state" class="hint" aria-live="polite"></span></div>
  </div><div class="card"><span class="label">You'll need</span><p class="hint">Google connected, so I can make the doc. I can only see files I create. <a href="#settings">Connect in Settings</a>.</p></div></div>`;
  $('e-go').addEventListener('click', async () => {
    const msg = { type: 'setup-essay', task: $('e-task').value.trim(), prompt: $('e-prompt').value.trim(), sources: $('e-src').value, author: $('e-author').value.trim(), style: $('e-style').value, instructor: $('e-instr').value.trim(), course: $('e-course').value.trim(), startBlock: true };
    if (msg.prompt.length < 20) { $('e-state').textContent = 'Paste the prompt or rubric first. A sentence or two is enough.'; return; }
    await store.set({ essayProfile: { author: msg.author, style: msg.style, instructor: msg.instructor, course: msg.course } });
    $('e-go').disabled = true; $('e-state').textContent = 'Setting you up…';
    let r = await send(msg);
    if (r && r.needsConsent) { if (confirm(r.text)) r = await send({ ...msg, consent: 'once' }); else { $('e-state').textContent = 'No problem.'; $('e-go').disabled = false; return; } }
    $('e-go').disabled = false;
    $('e-state').textContent = r && r.ok === false ? r.line : r && r.line ? r.line : 'Done. Your doc is open. Undo is under Anything, in Recent setups.';
    await loadAll();
  });
}

async function recipes() {
  const list = await loadSetups(store);
  const lock = pro() ? '' : `<div style="margin-bottom:16px">${proLock('One-tap recipes are on Pro', list.length ? `I've saved ${list.length} ${list.length === 1 ? 'recipe' : 'recipes'} for how you like things. On Free each setup starts from scratch. Pro uses them, so every setup comes out your way.` : 'Every setup teaches me how you like that kind of job. Pro uses what I learn, so the next one comes out your way.')}</div>`;
  $('s-body').innerHTML = lock + `<div class="card"><div class="card-h"><div><h2 class="t">How I set you up</h2><p class="hint">Each new kind of job teaches me how you like it. Next time I do it your way, even for a different project. This stays in your browser; only the few that look related go with a plan.</p></div>${list.length ? '<button class="btn sm danger" id="rc-wipe">Forget all</button>' : ''}</div>
    <div class="grid" style="gap:10px" id="rc-list">${list.map((s) => `<div class="note" data-id="${esc(s.id)}"><span class="ic">${icon('setup')}</span><h3>${esc(s.title)}</h3><div class="acts"><button class="ibtn" data-edit aria-label="Edit">${icon('edit')}</button><button class="ibtn" data-del aria-label="Forget">${icon('trash')}</button></div><p class="how">${s.how ? esc(s.how) : '<span class="muted">No special instructions. I use my own judgement.</span>'}</p><small>Done ${s.uses || 1} ${(s.uses || 1) === 1 ? 'time' : 'times'} · ${esc(s.steps ? s.steps.map(stepLine).join(' · ') : '')}</small></div>`).join('') || '<div class="empty">Nothing yet. Set me up for something and I\'ll learn how you like it.</div>'}</div></div>`;
  if ($('rc-wipe')) $('rc-wipe').addEventListener('click', async () => { if (!confirm('Forget everything I have learned about how you like things set up?')) return; await saveSetups(store, []); recipes(); });
  $('rc-list').addEventListener('click', async (e) => {
    const card = e.target.closest('[data-id]'); if (!card) return; const id = card.dataset.id;
    if (e.target.closest('[data-del]')) { if (!confirm('Forget how I set you up for this?')) return; await saveSetups(store, forget(await loadSetups(store), id)); return recipes(); }
    if (e.target.closest('[data-edit]')) {
      const s = (await loadSetups(store)).find((x) => x.id === id); if (!s) return;
      const how = card.querySelector('.how');
      how.outerHTML = `<div style="grid-column:2/-1;display:grid;gap:8px"><textarea class="field" rows="2" maxlength="400" placeholder="How you want this kind of job set up">${esc(s.how || '')}</textarea><div class="row"><button class="btn sm pri" data-save>Save</button><button class="btn sm ghost" data-cancel>Cancel</button></div></div>`;
      card.querySelector('textarea').focus(); return;
    }
    if (e.target.closest('[data-save]')) { await saveSetups(store, edit(await loadSetups(store), id, { how: card.querySelector('textarea').value })); toast('Saved. I\'ll do it that way.'); return recipes(); }
    if (e.target.closest('[data-cancel]')) recipes();
  });
}
