// Bodi on your screen. A small character that sits on top of the page. Drag him anywhere. Hover for today's numbers.
// He speaks up on his own. Everything he knows comes from the extension, over messages. He never reads the page.
(function () {
  if (window.top !== window || window.__bodiCompanion) return;
  window.__bodiCompanion = true;

  const HOST_ID = 'bodi-companion-9e2';
  const SIZE = 76;
  let host, root, snap = null, snapAt = 0, pos = { x: 0.94, y: 0.86 }, pinned = false, hoverTimer = null, pollTimer = null, hidden = false, sayTimer = null, dead = false;
  let moment = 'corner';

  const bodiP = import(chrome.runtime.getURL('bodi/bodi.js')).then(async (m) => { await m.ready; return m; }).catch(() => null);
  const send = (msg) => new Promise((res) => {
    if (dead) return res(null);
    try { chrome.runtime.sendMessage(msg, (r) => { if (chrome.runtime.lastError) { res(null); return; } res(r); }); } catch (e) { dead = true; res(null); }
  });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hms = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return h ? `${h}h ${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}s` : m ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`; };
  const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  const CSS = `
    :host{all:initial}*{box-sizing:border-box;margin:0}
    .wrap{position:fixed;z-index:2147483646;font-family:"Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;color:#F4F1EA;-webkit-font-smoothing:antialiased;user-select:none}
    .sprite{width:${SIZE}px;height:${SIZE}px;position:relative;cursor:grab;filter:drop-shadow(0 8px 14px rgba(0,0,0,.35));touch-action:none}
    .sprite.drag{cursor:grabbing}.sprite img{width:100%;height:100%;object-fit:contain;pointer-events:none;-webkit-user-drag:none}
    .ring{position:absolute;right:2px;bottom:6px;width:13px;height:13px;border-radius:50%;border:2px solid #12161F;background:#6F7687}
    .ring.on{background:#8FE0B9;animation:pulse 2.4s ease-in-out infinite}.ring.off{background:#F0A59A}
    @keyframes pulse{50%{box-shadow:0 0 0 5px rgba(143,224,185,.25)}}
    .card,.say{position:absolute;width:280px;background:rgba(22,27,39,.95);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-radius:16px;
      box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 24px 50px -14px rgba(0,0,0,.65);padding:14px 15px;animation:in .2s cubic-bezier(.2,.9,.3,1.2)}
    @keyframes in{from{opacity:0;transform:translateY(6px) scale(.97)}}
    .card h4{font:500 10.5px/1 "Bodi Mono",ui-monospace,monospace;letter-spacing:.09em;text-transform:uppercase;color:#9BA2B1;margin-bottom:11px;display:flex;justify-content:space-between}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px}
    .stat b{display:block;font:600 17px/1.1 "Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.stat span{font-size:11px;color:#9BA2B1}
    .blk{margin:12px 0 2px;padding:9px 11px;border-radius:10px;background:rgba(139,227,240,.1);box-shadow:inset 0 0 0 1px rgba(139,227,240,.3);font-size:12.5px;font-weight:500;display:flex;justify-content:space-between;gap:8px}
    .blk span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.blk b{font-variant-numeric:tabular-nums;color:#8BE3F0}
    ul{list-style:none;padding:0;margin:10px 0 0;display:flex;flex-direction:column;gap:4px}li{font-size:12px;color:#C9CDD6;display:flex;justify-content:space-between;gap:8px}li span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .row{display:flex;gap:6px;margin-top:12px;flex-wrap:wrap}
    button{font:600 12px/1 "Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;border:0;border-radius:9px;height:30px;padding:0 11px;cursor:pointer;background:rgba(18,22,31,.4);color:#F4F1EA;box-shadow:inset 0 0 0 1px rgba(244,241,234,.22)}
    button:hover{background:rgba(255,255,255,.06)}button.pri{background:#8BE3F0;color:#0E2430;box-shadow:none}button.pri:hover{background:#B5EEF7}
    .say p{padding-right:16px;font-size:13.5px;line-height:1.45;font-weight:500}
    .say input{width:100%;margin-top:10px;font:400 13px "Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;color:#F4F1EA;border:0;background:rgba(10,13,20,.55);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);border-radius:10px;height:36px;padding:0 11px;outline:none;user-select:text}
    .say input:focus{box-shadow:inset 0 0 0 1.5px #8BE3F0}
    .x{position:absolute;top:6px;right:8px;background:none;box-shadow:none;height:auto;padding:2px 6px;color:#6F7687;font-size:15px}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}
  `;

  function fonts() {
    if (document.getElementById('bodi-fonts-2')) return;
    const u = (f) => chrome.runtime.getURL('fonts/' + f);
    const st = document.createElement('style'); st.id = 'bodi-fonts-2';
    st.textContent =
      `@font-face{font-family:"Bodi Sans";font-weight:400;src:url(${u('MonaSans-Regular.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Sans";font-weight:500;src:url(${u('MonaSans-Medium.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Sans";font-weight:600 700;src:url(${u('MonaSans-SemiBold.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Serif";font-weight:400;src:url(${u('YoungSerif-Regular.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Mono";font-weight:400 700;src:url(${u('Compagnon-Medium.woff2')}) format("woff2")}`;
    (document.head || document.documentElement).appendChild(st);
  }

  async function build() {
    fonts();
    host = document.createElement('div'); host.id = HOST_ID;
    (document.body || document.documentElement).appendChild(host);
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div class="wrap" id="w"><div class="sprite" id="sp" role="button" tabindex="0" aria-label="Bodi. Drag to move, click for the menu"></div></div>`;
    await paintSprite();
    place();
    const sp = root.getElementById('sp');
    // drag
    let drag = null;
    sp.addEventListener('pointerdown', (e) => { sp.setPointerCapture(e.pointerId); drag = { sx: e.clientX, sy: e.clientY, ox: pos.x * innerWidth, oy: pos.y * innerHeight, moved: false }; });
    sp.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true; sp.classList.add('drag'); closeCard();
      pos = { x: Math.min(1, Math.max(0, (drag.ox + dx) / innerWidth)), y: Math.min(1, Math.max(0, (drag.oy + dy) / innerHeight)) };
      place();
    });
    sp.addEventListener('pointerup', async () => {
      if (!drag) return; const moved = drag.moved; drag = null; sp.classList.remove('drag');
      if (moved) { try { chrome.storage.local.set({ companionPos: pos }); } catch (e) {} return; }
      pinned = !pinned; if (pinned) openCard(); else closeCard();
    });
    sp.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pinned = !pinned; pinned ? openCard() : closeCard(); } });
    sp.addEventListener('pointerenter', () => { clearTimeout(hoverTimer); hoverTimer = setTimeout(openCard, 180); });
    root.getElementById('w').addEventListener('pointerleave', () => { clearTimeout(hoverTimer); if (!pinned) hoverTimer = setTimeout(closeCard, 350); });
    root.getElementById('w').addEventListener('pointerenter', () => clearTimeout(hoverTimer));
    addEventListener('resize', place);
    document.addEventListener('fullscreenchange', () => { host.style.display = document.fullscreenElement ? 'none' : ''; });
    refresh();
    setInterval(refresh, 10000);
  }

  async function paintSprite() {
    const b = await bodiP;
    const sp = root.getElementById('sp');
    sp.innerHTML = (b ? b.bodiHTML(moment, { size: SIZE, cls: 'bi' }) : '') + '<i class="ring" id="ring"></i>';
    const img = sp.querySelector('img'); if (img) img.removeAttribute('class');
    paintRing();
  }
  function paintRing() {
    const r = root && root.getElementById('ring'); if (!r || !snap) return;
    r.className = 'ring' + (snap.block && !snap.block.paused ? ' on' : snap.off ? ' off' : '');
    r.title = snap.block ? 'Bodi is watching this window' : 'Bodi is here';
  }
  function place() {
    const w = root.getElementById('w');
    const x = Math.min(innerWidth - SIZE - 6, Math.max(6, pos.x * innerWidth - SIZE / 2));
    const y = Math.min(innerHeight - SIZE - 6, Math.max(6, pos.y * innerHeight - SIZE / 2));
    w.style.left = x + 'px'; w.style.top = y + 'px';
  }
  async function refresh() {
    const r = await send({ type: 'snapshot' });
    if (!r || !r.ok) return;
    snap = r.snap; snapAt = Date.now();
    host.style.display = snap.companion === false || document.fullscreenElement ? 'none' : '';
    paintRing();
  }

  // ---- hover card ----
  function cardPlacement() {
    const x = pos.x * innerWidth, y = pos.y * innerHeight;
    return { left: x < innerWidth / 2, top: y < innerHeight / 2 };
  }
  function drawCard() {
    const card = root.getElementById('card'); if (!card || !snap) return;
    const el = Date.now() - snapAt; // between polls, keep the running numbers ticking
    const running = !!(snap.block && !snap.block.paused);
    const tick = snap.idle ? 0 : el;
    const top = (snap.top || []).map((s) => `<li><span>${esc(s.host)}</span><span>${hms(s.ms)}</span></li>`).join('');
    const open = (snap.tasks || []).filter((t) => !t.done).slice(0, 3).map((t) => `<li><span>• ${esc(t.text)}</span></li>`).join('');
    card.innerHTML = `<h4><span>Today</span><span>${snap.host ? esc(snap.host) : 'nothing open'}</span></h4>
      <div class="grid">
        <div class="stat"><b>${hms(snap.lockedMs + (running ? tick : 0))}</b><span>locked in</span></div>
        <div class="stat"><b>${hms(snap.offMs + (snap.off ? tick : 0))}</b><span>off task</span></div>
        <div class="stat"><b>${hms(snap.tabMs + tick)}</b><span>on this tab</span></div>
        <div class="stat"><b>${snap.streak} ${snap.streak === 1 ? 'day' : 'days'}</b><span>streak</span></div>
      </div>
      ${snap.block ? `<div class="blk"><span>${esc(snap.block.task)}</span><b>${snap.block.paused ? 'paused ' : ''}${clock(snap.block.leftMs - (snap.block.paused ? 0 : el))}</b></div>` : ''}
      ${top ? `<ul>${top}</ul>` : ''}${open ? `<ul style="margin-top:7px">${open}</ul>` : ''}
      <div class="row">${snap.block ? '' : '<button class="pri" data-a="block">Lock in 25</button>'}<button data-a="chat">Talk</button><button data-a="setup">Set me up</button><button data-a="app">Stats</button></div>`;
    card.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { act(b.dataset.a); if (b.dataset.a === 'block') { pinned = false; closeCard(); } }));
  }
  async function openCard() {
    if (root.getElementById('card')) return;
    await refresh();
    const c = document.createElement('div'); c.className = 'card'; c.id = 'card';
    const p = cardPlacement();
    c.style[p.left ? 'left' : 'right'] = (SIZE + 8) + 'px'; c.style[p.top ? 'top' : 'bottom'] = '0';
    root.getElementById('w').appendChild(c);
    drawCard();
    clearInterval(pollTimer);
    pollTimer = setInterval(async () => { if (!root.getElementById('card')) return clearInterval(pollTimer); if (Date.now() - snapAt > 4000) await refresh(); drawCard(); }, 1000);
  }
  function closeCard() { const c = root.getElementById('card'); if (c) c.remove(); clearInterval(pollTimer); pinned = false; }
  function act(id, extra) { send({ type: 'companion-action', id, ...(extra || {}) }); }

  // ---- speaking up ----
  function say(m) {
    closeCard();
    const old = root.getElementById('say'); if (old) old.remove();
    clearTimeout(sayTimer);
    moment = m.moment || 'speaking'; paintSprite();
    const s = document.createElement('div'); s.className = 'say'; s.id = 'say';
    const p = cardPlacement();
    s.style[p.left ? 'left' : 'right'] = (SIZE + 8) + 'px'; s.style[p.top ? 'top' : 'bottom'] = '0';
    const btns = (m.buttons || []).map((b, i) => `<button data-i="${i}" class="${b.primary ? 'pri' : ''}">${esc(b.label)}</button>`).join('');
    const input = m.type === 'ask' ? `<input id="q" type="text" maxlength="300" placeholder="${esc(m.placeholder || '')}" aria-label="Your answer">` : '';
    s.innerHTML = `<button class="x" aria-label="Dismiss">×</button><p>${esc(m.text)}</p>${input}${m.type === 'ask' ? '<div class="row"><button class="pri" id="go">Add to today</button><button id="skip">Not now</button></div>' : `<div class="row">${btns}</div>`}`;
    root.getElementById('w').appendChild(s);
    const done = () => { s.remove(); moment = 'corner'; paintSprite(); };
    s.querySelector('.x').addEventListener('click', done);
    s.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { const x = m.buttons[+b.dataset.i]; if (x.id !== 'dismiss') act(x.id, { task: x.task }); done(); }));
    if (m.type === 'ask') {
      const q = s.querySelector('#q'); setTimeout(() => q.focus(), 60);
      ['keydown', 'keyup', 'keypress'].forEach((t) => q.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'keydown' && e.key === 'Enter') s.querySelector('#go').click(); if (t === 'keydown' && e.key === 'Escape') done(); }));
      s.querySelector('#go').addEventListener('click', async () => {
        const text = q.value.trim(); if (!text) { q.focus(); return; }
        const r = await send({ type: 'today-add', text });
        done();
        const n = r && r.today ? r.today.tasks.filter((t) => !t.done).length : 0;
        if (n) say({ text: `Got it. ${n} on the list. Want me to set up the first one?`, moment: 'agreed', buttons: [{ id: 'setup', label: 'Set me up', primary: true, task: r.today.tasks.find((t) => !t.done).text }, { id: 'dismiss', label: 'Later' }] });
      });
      s.querySelector('#skip').addEventListener('click', () => { send({ type: 'today-asked' }); done(); });
    } else sayTimer = setTimeout(done, (m.ttl || 28) * 1000);
  }

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (!msg || msg.target !== 'companion') return;
    if (!host) return reply({ ok: false });
    if (msg.type === 'say' || msg.type === 'ask') { if (host && host.style.display !== 'none') { say(msg); reply({ ok: true }); } else reply({ ok: false }); }
    else if (msg.type === 'hide') { host.style.display = 'none'; reply({ ok: true }); }
  });
  try { chrome.storage.onChanged.addListener((c) => { if (c.settings) refresh(); }); } catch (e) {}

  // ---- engagement: counts only, never what was typed or clicked ----
  const eng = { clicks: 0, keys: 0, scrolls: 0 };
  addEventListener('click', () => eng.clicks++, { capture: true, passive: true });
  addEventListener('keydown', () => eng.keys++, { capture: true, passive: true });
  addEventListener('scroll', () => { eng.scrolls++; }, { capture: true, passive: true });
  addEventListener('wheel', () => { eng.scrolls++; }, { capture: true, passive: true });
  setInterval(() => {
    if (!(eng.clicks || eng.keys || eng.scrolls) || document.hidden) return;
    send({ type: 'engagement', ...eng }); eng.clicks = eng.keys = eng.scrolls = 0;
  }, 8000);

  (async () => {
    try {
      const d = await chrome.storage.local.get(['companionPos', 'webUrl']);
      if (d.companionPos) pos = d.companionPos;
      if (d.webUrl && d.webUrl === location.origin) return; // Bodi's own site has its own Bodi
    } catch (e) {}
    if (document.readyState === 'loading') await new Promise((r) => addEventListener('DOMContentLoaded', r, { once: true }));
    build();
  })();
})();
