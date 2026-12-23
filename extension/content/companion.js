// Bodi on your screen: just the mascot in the corner of every page, no badge or backdrop.
// Hover for today's numbers and the live timer. Click to chat. Drag him anywhere; he stays there on every page.
// He also speaks up on his own. "Hide" turns him off everywhere, and Settings turns him back on.
// Everything he knows comes from the extension, over messages: he never reads the page, and the page can't
// read him either, because the shadow root is closed and only real clicks and keys count.
(() => {
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  if (window.top !== window || !alive() || globalThis.__bodiPet?.alive()) return;

  const HOST_ID = 'bodi-companion-9e2';
  const STATE_MS = 5000, BUSY_MS = 1200;
  const CSS = `
  :host {
    all: initial !important;
    position: fixed !important;
    inset: 0 !important;
    pointer-events: none !important;
    z-index: 2147483645 !important;
  }
  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  .pet {
    position: absolute; right: 20px; bottom: 16px;
    color: #eff3ff; font: 13px/1.45 "Bodi Sans", "Mona Sans", -apple-system, "Segoe UI", system-ui, sans-serif; color-scheme: dark;
    --muted: #aab9d2; --gold: #ffda9e;
    display: grid; justify-items: end; gap: 7px;
  }
  button, input { font: inherit; }
  button { cursor: pointer; }
  button:disabled { cursor: default; opacity: .48; }
  :is(button, input, a):focus-visible { outline: 2px solid #80baff; outline-offset: 3px; }
  .pet > :is(.widget, .panel, .say) { pointer-events: auto; }
  .pet.passive > :is(.widget, .panel, .say) { pointer-events: none; }
  .pet.left { justify-items: start; }
  .pet.top > .widget { order: -1; }
  .pet.dragging .mascot { animation: none; transform: scale(1.06); cursor: grabbing; }
  .widget {
    cursor: grab; touch-action: none;
    display: block; padding: 0; margin: 0; border: 0; color: inherit; background: none; box-shadow: none;
    border-radius: 0; appearance: none; -webkit-tap-highlight-color: transparent;
  }
  .mascot { width: 84px; height: 84px; object-fit: contain; display: block; user-select: none;
    transform-origin: 50% 90%; animation: float 3s ease-in-out infinite;
    filter: drop-shadow(0 3px 6px #08152c80); }
  .widget:hover .mascot, .widget:focus-visible .mascot { animation: bounce .45s ease both; }
  .widget[data-busy="true"] .mascot { animation: think 1.15s ease-in-out infinite; }
  .widget[data-running="true"] .mascot { filter: drop-shadow(0 3px 6px #08152c80) drop-shadow(0 0 10px #94f1d566); }
  .card {
    pointer-events: none; width: 286px; padding: 13px 15px; border-radius: 17px;
    background: linear-gradient(145deg, #1c2943f5, #101a2df5); border: 1px solid #566986;
    box-shadow: 0 14px 40px #050a19aa; animation: emerge .16s ease-out both;
  }
  .card dl { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 0; }
  .card dt { color: var(--muted); font-size: 10px; letter-spacing: .06em; text-transform: uppercase; }
  .card dd { margin: 2px 0 0; color: #fff; font-size: 15px; font-weight: 650; }
  .card small { display: block; color: var(--muted); font-size: 11px; margin-top: 8px; }
  .live { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid #8ba2c92b; }
  .live-task { color: #dce7fa; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .live-time { color: var(--gold); font-size: 15px; font-variant-numeric: tabular-nums; }
  .panel {
    display: grid; grid-template-rows: auto minmax(0, 1fr) auto; width: min(328px, calc(100vw - 35px));
    height: min(322px, calc(100dvh - 126px)); min-height: 0;
    overflow: hidden; background: linear-gradient(145deg, #202d47, #121e33 67%, #10192b);
    border: 1px solid #566986; border-radius: 19px;
    box-shadow: 0 16px 48px #050a19aa, inset 0 1px #a8c1f020;
    animation: emerge .19s ease-out both;
  }
  header { min-width: 0; display: grid; grid-template-columns: 33px minmax(0, 1fr) auto auto; align-items: center;
    gap: 7px; padding: 10px 10px 9px; border-bottom: 1px solid #8ba2c92b; }
  .avatar { width: 33px; height: 33px; border-radius: 9px; background: #ffffff0c; }
  .name { display: block; color: #fff; font-size: 14px; font-weight: 700; }
  .status { display: block; color: var(--muted); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .header-btn { display: grid; place-items: center; background: #ffffff0e; color: #dce7fa; border: 0; border-radius: 8px; padding: 3px 7px; min-height: 27px; }
  .header-btn:hover { background: #ffffff22; }
  .chat { min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow: auto; overscroll-behavior: contain; padding: 10px; scrollbar-width: thin; }
  .message { padding: 7px 10px; max-width: 93%; align-self: flex-start; border-radius: 11px; background: #ffffff14; color: #eef3ff; white-space: pre-wrap; overflow-wrap: anywhere; }
  .message.me { align-self: flex-end; background: var(--gold); color: #172238; }
  .message a { color: #a6d1ff; text-underline-offset: .15em; }
  .message.me a { color: inherit; }
  .notice { color: var(--muted); font-size: 12px; padding: 2px 1px; }
  .compose { display: flex; align-items: center; gap: 6px; margin: 0 9px 9px; padding: 3px 4px 3px 9px;
    border: 1px solid #61728c75; border-radius: 12px; background: #0c1425; }
  input { width: 100%; min-width: 0; padding: 4px 1px; color: #f3f7ff; border: 0; background: none; }
  .compose:focus-within, .say input:focus { border-color: #80baff; }
  input:focus-visible { outline: none !important; }
  input::placeholder { color: var(--muted); }
  .send { background: var(--gold); color: #172238; border: 0; border-radius: 9px; font-weight: 700; }
  .send { width: 28px; height: 28px; flex: 0 0 28px; }
  .row { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { border: 0; border-radius: 9px; padding: 6px 11px; font-size: 12px; font-weight: 650; background: #ffffff14; color: #eef3ff; }
  .chip:hover { background: #ffffff26; }
  .chip.pri { background: var(--gold); color: #172238; }
  .say { position: relative; width: min(286px, calc(100vw - 35px)); padding: 13px 15px; border-radius: 17px; display: grid; gap: 10px;
    background: linear-gradient(145deg, #1c2943f5, #101a2df5); border: 1px solid #566986; box-shadow: 0 14px 40px #050a19aa; animation: emerge .19s ease-out both; }
  .say p { margin: 0; padding-right: 18px; font-size: 13.5px; font-weight: 550; color: #fff; }
  .say input { padding: 8px 10px; border: 1px solid #61728c75; border-radius: 11px; background: #0c1425; }
  .say .x { position: absolute; top: 7px; right: 9px; border: 0; background: none; color: var(--muted); padding: 3px 5px; }
  @keyframes float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
  @keyframes think { 0%,100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
  @keyframes bounce { 30% { transform: translateY(-8px) rotate(-6deg); } 72% { transform: translateY(1px) scale(1.04,.96); } }
  @keyframes emerge { from { opacity: 0; translate: 0 6px; } to { opacity: 1; translate: 0 0; } }
  @media (max-width: 400px) { .pet { right: 10px; bottom: 9px; } .mascot { width: 60px; height: 60px; } }
  @media (prefers-reduced-motion: reduce) { .pet *, .pet *::before { animation: none !important; } }
  `;

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  const art = (name) => chrome.runtime.getURL(`bodi/mood/mood-${name}-256.webp`);
  const STATE = { working: 'Focusing', distracted: 'Distracted', idle: 'Idle', away: 'Away' };
  const POSE = { hello: 'encourage', nudge: 'unimpressed', agreed: 'proud' };

  // ---- what's on screen ----
  const portrait = el('img', { className: 'mascot', alt: '', draggable: false, src: art('watch') });
  const widget = el('button', { type: 'button', className: 'widget', id: 'sp' }, portrait);
  widget.setAttribute('aria-label', 'Chat with Bodi');
  widget.setAttribute('aria-expanded', 'false');
  widget.setAttribute('aria-controls', 'pet-chat');

  const liveTask = el('span', { className: 'live-task' });
  const liveTime = el('strong', { className: 'live-time' });
  const live = el('div', { className: 'live', hidden: true }, liveTask, liveTime);
  const stat = (label) => { const dd = el('dd', { textContent: '…' }); return [el('div', {}, el('dt', { textContent: label }), dd), dd]; };
  const [todayRow, today] = stat('Today');
  const [blocksRow, blocks] = stat('Sessions');
  const [streakRow, streak] = stat('Streak');
  const [focusRow, focus] = stat('Focused');
  const card = el('div', { className: 'card', id: 'card', hidden: true }, live, el('dl', {}, todayRow, blocksRow, streakRow, focusRow), el('small', { textContent: 'Click to chat with Bodi' }));
  card.setAttribute('role', 'status');

  const status = el('span', { className: 'status' });
  const hide = el('button', { className: 'header-btn', type: 'button', id: 'hide', textContent: 'Hide', title: "Hide Bodi on every page. Turn him back on in Bodi's Settings." });
  const close = el('button', { className: 'header-btn', type: 'button', id: 'close', textContent: '✕', title: 'Close chat' });
  close.setAttribute('aria-label', 'Close Bodi chat');
  const header = el('header', {}, el('img', { className: 'avatar', alt: '', src: art('watch') }), el('div', {}, el('span', { className: 'name', textContent: 'Bodi' }), status), hide, close);
  const transcript = el('div', { className: 'chat', id: 'list' });
  transcript.setAttribute('role', 'log');
  transcript.setAttribute('aria-label', 'Bodi conversation');
  const input = el('input', { id: 'msg', placeholder: 'Message Bodi…', maxLength: 800, autocomplete: 'off' });
  input.setAttribute('aria-label', 'Message Bodi');
  const send = el('button', { className: 'send', type: 'button', id: 'send', textContent: '↑' });
  send.setAttribute('aria-label', 'Send message');
  const panel = el('section', { className: 'panel', id: 'pet-chat', hidden: true }, header, transcript, el('div', { className: 'compose' }, input, send));
  panel.setAttribute('aria-label', 'Bodi chat');

  const pet = el('div', { className: 'pet', hidden: true }, panel, card, widget);
  const host = el('div', { id: HOST_ID });
  const root = host.attachShadow({ mode: 'closed' });
  root.append(el('style', { textContent: CSS }), pet);

  // ---- state ----
  let state = { snap: null, messages: [], busy: false, confirm: null }, stateAt = 0;
  let pageFocus = null, lastRender = '', error = '', submitting = false, hovering = false, pose = null, bubble = null, bubbleTimer = null, version = 0;
  const holds = new Map();
  globalThis.__bodiPet = {
    alive, root,
    /** The browser agent makes Bodi see-through while it clicks or types here, and invisible while it takes a picture. */
    hold(id, mode) {
      if (mode === 'keyboard') root.activeElement?.blur();
      clearTimeout(holds.get(id)?.timer);
      holds.delete(id);
      if (mode) holds.set(id, { mode, timer: setTimeout(() => globalThis.__bodiPet.hold(id), mode === 'capture' ? 45000 : 2500) });
      pet.classList.toggle('passive', holds.size > 0);
      pet.style.visibility = [...holds.values()].some((h) => h.mode === 'capture') ? 'hidden' : '';
    },
  };

  async function request(message) {
    try { if (alive()) return await chrome.runtime.sendMessage(message); } catch { /* the extension was reloaded under this tab */ }
    return null;
  }

  async function sync() {
    if (!alive()) return host.remove();
    if (document.visibilityState !== 'visible') return;
    const asked = version;
    const r = await request({ type: 'pet-state' });
    if (!r?.ok || asked !== version) return;
    state = r; stateAt = Date.now();
    render();
  }

  // ---- drawing ----
  const minutes = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`.replace(/ 0 min$/, ''); };
  const block = () => state.snap?.block || null;
  function leftMs() { const b = block(); return b ? Math.max(0, b.leftMs - (b.paused ? 0 : Date.now() - stateAt)) : 0; }

  function renderClock() {
    const b = block();
    widget.dataset.running = String(!!b && !b.paused);
    live.hidden = !b;
    if (!b) return;
    const s = Math.ceil(leftMs() / 1000);
    liveTask.textContent = `${b.paused ? 'Paused' : STATE[state.snap.state] || 'Focusing'} · ${b.task || 'Focus block'}`;
    liveTime.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function renderCard() {
    card.hidden = !hovering || !panel.hidden || !!bubble;
    const s = state.snap;
    if (card.hidden || !s) return;
    today.textContent = minutes(s.lockedMs);
    blocks.textContent = String(s.blocksDone);
    streak.textContent = `${s.streak} d`;
    focus.textContent = s.focusPercent == null ? '–' : `${s.focusPercent}%`;
    focusRow.title = "Share of today's locked-in time you were really working, not idle or distracted";
  }
  function messageRow({ role, content }) {
    const row = el('div', { className: role === 'user' ? 'message me' : 'message' });
    for (const part of role === 'user' ? [content] : String(content).split(/(https?:\/\/[^\s<>]+)/g)) {
      const [, url, tail] = /^https?:\/\//.test(part) ? part.match(/^(.+?)([.,;!?)\]]*)$/) : [];
      let link = null;
      try { const u = new URL(url); if (!u.username && !u.password) link = u.href; } catch { /* plain words */ }
      if (link) row.append(el('a', { href: link, target: '_blank', rel: 'noreferrer noopener', textContent: url }), tail || ''); else row.append(part);
    }
    return row;
  }
  // The first time Bodi does a kind of action he asks. "Just do it from now on" remembers that kind.
  function confirmRow({ text }) {
    const row = el('div', { className: 'row' });
    for (const [label, consent, cls] of [['Yes', 'once', ' pri'], ['Just do it from now on', 'always', ''], ['No', 'no', '']]) {
      const b = el('button', { type: 'button', className: 'chip' + cls, textContent: label });
      b.addEventListener('click', (e) => { if (e.isTrusted) void ask({ type: 'pet-confirm', consent }); });
      row.append(b);
    }
    return [messageRow({ role: 'assistant', content: text }), row];
  }
  function render() {
    pet.hidden = !state.snap || state.snap.companion === false || !!document.fullscreenElement;
    if (pet.hidden && !panel.hidden) { panel.hidden = true; widget.setAttribute('aria-expanded', 'false'); }
    renderClock();
    renderCard();
    const busy = state.busy || submitting, b = block();
    widget.dataset.busy = String(busy);
    const mood = pose || (busy || (b && !b.paused) ? 'focus' : 'watch');
    if (portrait.getAttribute('src') !== art(mood)) portrait.src = art(mood);
    if (panel.hidden) return;
    status.textContent = b ? (b.paused ? `Paused: ${b.task || 'focus block'}` : `Focusing on ${b.task || 'your block'}`) : 'Ready to lock in';
    status.title = status.textContent;
    send.disabled = busy || !input.value.trim();
    const now = JSON.stringify([state.messages, busy, error, state.confirm]);
    if (now === lastRender) return;
    lastRender = now;
    transcript.replaceChildren(...(state.messages.length ? state.messages : [{ role: 'assistant', content: 'What are we working on? Ask me to start a timer, open something or help with this page.' }]).map(messageRow));
    if (state.confirm && !busy) transcript.append(...confirmRow(state.confirm));
    if (busy) transcript.append(el('div', { className: 'notice', textContent: 'Bodi is working…' }));
    if (error) transcript.append(el('div', { className: 'notice', textContent: error }));
    transcript.scrollTop = transcript.scrollHeight;
  }

  // ---- chatting ----
  function setOpen(open) {
    if (open) { pageFocus = document.activeElement; endBubble(); }
    panel.hidden = !open;
    widget.setAttribute('aria-expanded', String(open));
    render();
    if (open) { input.focus(); void sync(); } else widget.focus({ preventScroll: true });
  }
  async function ask(message) {
    if (submitting || state.busy) return;
    error = ''; submitting = true; version++;
    // Give the page back the focus it had, so "type this here" lands where the person was.
    root.activeElement?.blur();
    if (pageFocus instanceof HTMLElement && pageFocus !== host && pageFocus.isConnected) pageFocus.focus({ preventScroll: true });
    if (message.text) state = { ...state, messages: [...state.messages, { role: 'user', content: message.text }] };
    state = { ...state, confirm: null };
    render();
    const r = await request(message);
    if (!r?.ok) {
      error = alive() ? 'Couldn’t send that. Try again.' : 'Reload this tab to reconnect to Bodi.';
      if (message.text && !input.value) input.value = message.text;
    }
    submitting = false; version++;
    await sync();
    render();
  }
  function sendMessage() {
    const text = input.value.trim();
    if (!text || submitting || state.busy) return;
    input.value = '';
    void ask({ type: 'pet-ask', text });
  }

  // ---- speaking up on his own ----
  function endBubble() { clearTimeout(bubbleTimer); bubble?.remove(); bubble = null; pose = null; render(); }
  function say(m) {
    endBubble();
    const act = (x) => { if (x.id !== 'dismiss') void request({ type: 'companion-action', id: x.id, task: x.task, key: x.key }); endBubble(); };
    const x = el('button', { type: 'button', className: 'x', textContent: '✕' });
    x.setAttribute('aria-label', 'Dismiss');
    x.addEventListener('click', endBubble);
    const row = el('div', { className: 'row' });
    const chip = (label, primary, fn) => { const b = el('button', { type: 'button', className: 'chip' + (primary ? ' pri' : ''), textContent: label }); b.addEventListener('click', fn); row.append(b); return b; };
    bubble = el('div', { className: 'say', id: 'say' }, el('p', { textContent: m.text }), x);
    bubble.setAttribute('role', 'status');
    if (m.type === 'ask') {
      const q = el('input', { id: 'q', maxLength: 300, placeholder: m.placeholder || '', autocomplete: 'off' });
      q.setAttribute('aria-label', 'Your answer');
      const add = async () => {
        const text = q.value.trim();
        if (!text) return q.focus();
        const r = await request({ type: 'today-add', text });
        endBubble();
        const open = (r?.today?.tasks || []).filter((t) => !t.done);
        if (open.length) say({ text: `Got it. ${open.length} on the list. Want me to set up the first one?`, moment: 'agreed', buttons: [{ id: 'setup', label: 'Set me up', primary: true, task: open[0].text }, { id: 'dismiss', label: 'Later' }] });
      };
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void add(); } });
      chip('Add to today', true, add);
      chip('Not now', false, () => { void request({ type: 'today-asked' }); endBubble(); });
      bubble.append(q);
    } else {
      (m.buttons || []).forEach((b, i) => { chip(b.label, b.primary, () => act(b)).dataset.i = String(i); });
      bubbleTimer = setTimeout(endBubble, (m.ttl || 28) * 1000);
    }
    bubble.append(row);
    pet.insertBefore(bubble, widget);
    pose = POSE[m.moment] || 'watch';
    render();
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id || msg?.target !== 'companion') return;
    const can = host.isConnected && !pet.hidden && panel.hidden; // don't talk over a chat
    if (can) say(msg);
    reply({ ok: can });
  });

  // ---- place and drag ----
  // The spot is kept as a share of the window, so it carries across tabs, sites and window sizes.
  // His card and chat open towards the middle of the screen.
  let place = null, drag = null, dragged = false;
  function applyPlace() {
    for (const side of ['left', 'right', 'top', 'bottom']) pet.style[side] = '';
    pet.classList.remove('left', 'top');
    if (!place) return;
    const size = widget.offsetWidth || 84, margin = 6, vw = innerWidth, vh = innerHeight;
    const cx = Math.min(Math.max(place.x * vw, size / 2 + margin), vw - size / 2 - margin);
    const cy = Math.min(Math.max(place.y * vh, size / 2 + margin), vh - size / 2 - margin);
    const left = cx < vw / 2, top = cy < vh / 2;
    pet.classList.toggle('left', left);
    pet.classList.toggle('top', top);
    pet.style.left = left ? `${cx - size / 2}px` : 'auto';
    pet.style.right = left ? 'auto' : `${vw - cx - size / 2}px`;
    pet.style.top = top ? `${cy - size / 2}px` : 'auto';
    pet.style.bottom = top ? 'auto' : `${vh - cy - size / 2}px`;
  }
  const validPlace = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null);
  widget.addEventListener('pointerdown', (e) => {
    if (!e.isTrusted || e.button !== 0) return;
    const r = widget.getBoundingClientRect();
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2), moved: false };
    dragged = false;
    widget.setPointerCapture(e.pointerId); // keep the moves when a quick drag leaves him behind
  });
  widget.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      drag.moved = true;
      pet.classList.add('dragging');
      hovering = false;
      renderCard();
    }
    place = { x: (e.clientX - drag.dx) / innerWidth, y: (e.clientY - drag.dy) / innerHeight };
    applyPlace();
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) {
      dragged = true;
      pet.classList.remove('dragging');
      if (alive()) chrome.storage.local.set({ companionPos: place }).catch(() => {});
    }
    drag = null;
  };
  widget.addEventListener('pointerup', endDrag);
  widget.addEventListener('pointercancel', endDrag);

  // ---- hover, click, keys ----
  const hover = (on) => { if (drag?.moved) return; hovering = on; renderCard(); if (on) void sync(); };
  widget.addEventListener('pointerenter', () => hover(true));
  widget.addEventListener('pointerleave', () => hover(false));
  widget.addEventListener('focus', () => { if (widget.matches(':focus-visible')) hover(true); });
  widget.addEventListener('blur', () => hover(false));
  widget.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    if (e.isTrusted) { hovering = false; setOpen(panel.hidden); }
  });
  close.addEventListener('click', () => setOpen(false));
  hide.addEventListener('click', async (e) => {
    if (e.isTrusted) await request({ type: 'pet-hide' });
  });
  send.addEventListener('click', (e) => { if (e.isTrusted) sendMessage(); });
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => { if (e.isTrusted && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendMessage(); } });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!panel.hidden) { e.preventDefault(); setOpen(false); } else if (bubble) endBubble(); }
  });
  // Keep the page's shortcuts (YouTube's "k", Docs' hotkeys) from firing while someone types to Bodi.
  for (const type of ['keydown', 'keyup', 'keypress', 'click', 'input', 'pointerdown', 'pointerup']) root.addEventListener(type, (e) => e.stopPropagation());

  // ---- engagement: counts only, never what was typed or clicked ----
  const eng = { clicks: 0, keys: 0, scrolls: 0 };
  addEventListener('click', () => { eng.clicks++; }, { capture: true, passive: true });
  addEventListener('keydown', () => { eng.keys++; }, { capture: true, passive: true });
  addEventListener('scroll', () => { eng.scrolls++; }, { capture: true, passive: true });
  addEventListener('wheel', () => { eng.scrolls++; }, { capture: true, passive: true });
  setInterval(() => {
    if (!(eng.clicks || eng.keys || eng.scrolls) || document.hidden) return;
    void request({ type: 'engagement', ...eng }); eng.clicks = eng.keys = eng.scrolls = 0;
  }, 8000);

  function fonts() {
    if (document.getElementById('bodi-fonts-2')) return;
    const face = (family, weight, file) => `@font-face{font-family:"${family}";font-weight:${weight};src:url(${chrome.runtime.getURL('fonts/' + file)}) format("woff2")}`;
    document.head?.append(el('style', { id: 'bodi-fonts-2', textContent:
      face('Bodi Sans', 400, 'MonaSans-Regular.woff2') + face('Bodi Sans', 500, 'MonaSans-Medium.woff2') + face('Bodi Sans', '600 700', 'MonaSans-SemiBold.woff2') +
      face('Bodi Serif', 400, 'YoungSerif-Regular.woff2') + face('Bodi Mono', '400 700', 'Compagnon-Medium.woff2') }));
  }

  (async () => {
    const saved = await chrome.storage.local.get(['companionPos', 'webUrl']).catch(() => ({}));
    if (saved.webUrl && saved.webUrl === location.origin) return; // Bodi's own site has its own Bodi
    place = validPlace(saved.companionPos);
    document.getElementById(HOST_ID)?.remove(); // left behind by an extension update
    fonts();
    document.documentElement.append(host);
    applyPlace();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.companionPos && !drag?.moved) { place = validPlace(changes.companionPos.newValue); applyPlace(); }
      if (changes.settings || changes.block) void sync();
    });
    addEventListener('resize', applyPlace);
    addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('fullscreenchange', render);
    let next = 0;
    const timer = setInterval(() => {
      if (!alive()) { clearInterval(timer); return host.remove(); }
      if (document.visibilityState !== 'visible') return;
      if (!pet.hidden) { renderClock(); renderCard(); }
      if (Date.now() >= next) { next = Date.now() + (state.busy ? BUSY_MS : STATE_MS); void sync(); }
    }, 1000);
    await sync();
    applyPlace();
  })();
})();
