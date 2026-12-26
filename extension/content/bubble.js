// Injected by the background worker when Bodi has something to say on a page.
// Everything lives in a shadow root so the page's CSS can't touch him.
(function () {
  if (window.__bodiLoaded) return;
  window.__bodiLoaded = true;

  const HOST_ID = 'bodi-root-7f3a';
  let host = null, shadow = null, timers = [];
  let pill = null, showing = ''; // the small timer while Bodi has let you in; a bubble covers it and it comes back after

  // Shared sprite helper. Content scripts are classic scripts, so it comes in with a dynamic import.
  const bodiP = import(chrome.runtime.getURL('bodi/bodi.js')).then(async (m) => { await m.ready; return m; }).catch(() => null);

  function clearTimers() { timers.forEach(clearInterval); timers = []; }

  function ensureFonts() {
    if (document.getElementById('bodi-fonts-2')) return;
    const u = (f) => chrome.runtime.getURL('fonts/' + f);
    const st = document.createElement('style');
    st.id = 'bodi-fonts-2';
    st.textContent =
      `@font-face{font-family:"Bodi Sans";font-weight:400;src:url(${u('Geist-Variable.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Sans";font-weight:500;src:url(${u('Geist-Variable.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Sans";font-weight:600 700;src:url(${u('Geist-Variable.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Serif";font-weight:400;src:url(${u('YoungSerif-Regular.woff2')}) format("woff2")}`;
    (document.head || document.documentElement).appendChild(st);
  }

  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box;margin:0}
    .wrap{position:fixed;z-index:2147483647;font-family:"Bodi Sans","Geist",-apple-system,"Segoe UI",system-ui,sans-serif;color:#F2F5F9;-webkit-font-smoothing:antialiased}
    .bubble{right:20px;bottom:20px;width:330px;display:flex;gap:12px;align-items:flex-start;padding:14px 14px 14px 12px;border-radius:20px 20px 6px 20px;
      background:#172436;
      box-shadow:inset 0 0 0 1px rgba(210,230,255,.1),0 24px 50px -14px rgba(2,8,20,.5);animation:in .28s cubic-bezier(.2,.9,.3,1.2)}
    @keyframes in{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}
    .face{flex:none;width:64px;height:64px;margin:-6px 0 -8px -2px;border-radius:16px;background:#24384F;box-shadow:inset 0 0 0 1px rgba(210,230,255,.08);overflow:hidden;padding-top:8px}
    .txt{flex:1;min-width:0}
    p{font-size:14px;line-height:1.45;font-weight:500;letter-spacing:-.005em;color:#F2F5F9}
    .row{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
    button{font:600 13px/1 "Bodi Sans","Geist",-apple-system,"Segoe UI",system-ui,sans-serif;border:0;border-radius:99px;height:36px;padding:0 15px;cursor:pointer;
      background:#172436;color:#F2F5F9;box-shadow:inset 0 0 0 1px rgba(210,230,255,.22);transition:background .12s,box-shadow .12s}
    button:hover{background:rgba(210,230,255,.06);box-shadow:inset 0 0 0 1px rgba(210,230,255,.45)}button:active{transform:translateY(1px)}
    button.pri{background:#8BE3F0;color:#0C1924;box-shadow:none}button.pri:hover{background:#A9EEF8}
    button:focus-visible{outline:2px solid #8BE3F0;outline-offset:2px}
    .bar{height:3px;border-radius:2px;background:rgba(210,230,255,.1);margin-top:12px;overflow:hidden}
    .bar i{display:block;height:100%;width:100%;background:#F2A33A;transform-origin:left;animation:shrink linear forwards}
    @keyframes shrink{to{transform:scaleX(0)}}
    .pill{left:20px;bottom:20px;display:flex;align-items:center;gap:10px;max-width:min(380px,calc(100vw - 40px));height:48px;padding:0 6px 0 18px;border-radius:99px;background:#101B2D;box-shadow:inset 0 0 0 1px rgba(210,230,255,.16),0 18px 40px -12px rgba(2,8,20,.55);animation:in .28s cubic-bezier(.2,.9,.3,1.2)}
    .pill b{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;color:#FFD79A}.pill span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:500}
    .pill button{height:36px;border-radius:99px}
    .scrim{inset:0;display:flex;align-items:center;justify-content:center;background:#0B111B;animation:fade .25s}
    @keyframes fade{from{opacity:0}}
    .card{width:min(420px,calc(100vw - 32px));text-align:center;background:#172436;border-radius:24px;padding:28px 26px 24px;box-shadow:inset 0 0 0 1px rgba(210,230,255,.1),0 40px 90px -20px rgba(2,8,20,.5);animation:in .3s cubic-bezier(.2,.9,.3,1.2)}
    .card .big{width:150px;height:150px;margin:-6px auto 6px}
    .card p{font-family:"Bodi Serif","Young Serif",Georgia,serif;font-weight:400;font-size:25px;line-height:1.2;letter-spacing:-.01em}
    .card .row{justify-content:center;margin-top:20px}
    .card small{display:block;margin-top:14px;font:500 11px/1.4 "Bodi Sans",system-ui,sans-serif;color:#A9B8CB}
    .bodi-img{display:block;width:100%;height:100%;object-fit:contain;transform-origin:50% 100%;animation:bodibob 3.2s ease-in-out infinite}
    @keyframes bodibob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3%)}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}
  `;

  function mount() {
    ensureFonts();
    if (host && host.isConnected) return;
    host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      (document.body || document.documentElement).appendChild(host);
    }
    shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
  }

  function hide() {
    clearTimers();
    if (host) host.remove();
    host = shadow = null; showing = '';
    document.querySelectorAll('[data-bodi-paused]').forEach((m) => delete m.dataset.bodiPaused);
  }

  /** After a bubble goes, the timer is still there. */
  function done() { hide(); if (pill && pill.until > Date.now()) showPill(pill); }
  function showPill(p) {
    if (showing === 'pill' && pill && pill.until === p.until) return;
    pill = p;
    if (showing === 'bubble') return;
    clearTimers();
    mount();
    showing = 'pill';
    shadow.innerHTML = `<style>${CSS}</style><div class="wrap pill" role="group" aria-label="Bodi let you in for a while"><b id="clock"></b><span>${esc(p.text)}</span><button>Done</button></div>`;
    const clock = shadow.getElementById('clock');
    const paint = () => { const s = Math.max(0, Math.ceil((p.until - Date.now()) / 1000)); clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (!s) { pill = null; hide(); } };
    paint();
    timers.push(setInterval(paint, 1000));
    shadow.querySelector('button').addEventListener('click', () => { pill = null; send('pass-done', p); hide(); });
  }

  function send(id, payload, auto) {
    try { chrome.runtime.sendMessage({ type: 'bubble-action', id, kind: payload.kind, auto: !!auto }); } catch (e) {}
  }

  async function show(p) {
    if (p.layout === 'pill') return showPill(p);
    const bodi = await bodiP;
    clearTimers();
    mount();
    showing = 'bubble';
    const fs = p.layout === 'lock';
    const face = bodi ? bodi.bodiHTML(p.moment || 'idle', { size: fs ? 150 : 64 }) : '';
    const btns = (p.buttons || []).map((b) => `<button data-id="${b.id}" class="${b.primary ? 'pri' : ''}">${esc(b.label)}</button>`).join('');
    const fullscreen = p.layout === 'lock';
    shadow.innerHTML = `<style>${CSS}</style>` + (fullscreen
      ? `<div class="wrap scrim"><div class="card"><div class="big">${face}</div><p id="t">${esc(p.text)}</p>` +
        `<div class="row">${btns}</div><small id="sub"></small></div></div>`
      : `<div class="wrap bubble" role="status"><div class="face">${face}</div><div class="txt"><p id="t">${esc(p.text)}</p>` +
        `<div class="row">${btns}</div>${p.auto ? `<div class="bar"><i style="animation-duration:${p.auto.seconds}s"></i></div>` : ''}</div></div>`);
    if (fullscreen) pauseMedia();

    shadow.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.id;
      clearTimers();
      send(id, p);
      done();
    }));

    if (p.auto) {
      timers.push(setTimeout(() => { send(p.auto.id, p, true); done(); }, p.auto.seconds * 1000));
    }
    if (p.ttl) timers.push(setTimeout(done, p.ttl * 1000));
  }

  function pauseMedia() {
    document.querySelectorAll('video,audio').forEach((m) => { try { if (!m.paused) { m.dataset.bodiPaused = '1'; m.pause(); } } catch (e) {} });
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg && msg.type === 'show') { show(msg.payload).then(() => reply({ ok: true })); return true; }
    else if (msg && msg.type === 'hide') { done(); reply({ ok: true }); }
    else if (msg && msg.type === 'ping') reply({ ok: !!host });
  });
})();
