// Injected by the background worker when Bodi has something to say on a page.
// Everything lives in a shadow root so the page's CSS can't touch him.
(function () {
  if (window.__bodiLoaded) return;
  window.__bodiLoaded = true;

  const HOST_ID = 'bodi-root-7f3a';
  let host = null, shadow = null, timers = [];

  // Shared sprite helper. Content scripts are classic scripts, so it comes in with a dynamic import.
  const bodiP = import(chrome.runtime.getURL('bodi/bodi.js')).then(async (m) => { await m.ready; return m; }).catch(() => null);

  function clearTimers() { timers.forEach(clearInterval); timers = []; }

  function ensureFonts() {
    if (document.getElementById('bodi-fonts')) return;
    const u = (f) => chrome.runtime.getURL('fonts/' + f);
    const st = document.createElement('style');
    st.id = 'bodi-fonts';
    st.textContent =
      `@font-face{font-family:"Bodi Inter";font-weight:400;src:url(${u('inter-400.ttf')}) format("truetype")}` +
      `@font-face{font-family:"Bodi Inter";font-weight:600;src:url(${u('inter-600.ttf')}) format("truetype")}` +
      `@font-face{font-family:"Bodi Newsreader";font-weight:400;src:url(${u('newsreader-400.ttf')}) format("truetype")}`;
    (document.head || document.documentElement).appendChild(st);
  }

  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box;margin:0}
    .wrap{position:fixed;z-index:2147483647;font-family:"Bodi Inter",Inter,-apple-system,"Segoe UI",system-ui,sans-serif;color:#14407A;-webkit-font-smoothing:antialiased}
    .bubble{right:20px;bottom:20px;width:316px;display:flex;gap:12px;align-items:flex-start;padding:14px;border-radius:20px 20px 6px 20px;
      background:rgba(255,255,255,.94);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
      box-shadow:0 0 0 .5px rgba(20,64,122,.18),0 18px 44px -12px rgba(20,64,122,.5);animation:in .28s cubic-bezier(.2,.9,.3,1.2)}
    @keyframes in{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}
    @keyframes bob{50%{transform:translateY(-3px)}}
    .face{flex:none;width:64px;height:64px;margin:-6px 0 -8px -4px}
    .txt{flex:1;min-width:0}
    p{font-size:14px;line-height:1.42;font-weight:600;letter-spacing:-.005em;color:#14407A}
    .row{display:flex;gap:8px;margin-top:11px;flex-wrap:wrap}
    button{font:600 13px/1 "Bodi Inter",Inter,system-ui,sans-serif;border:0;border-radius:999px;padding:9px 14px;cursor:pointer;
      background:#E6F1FC;color:#14407A;transition:transform .12s,background .12s}
    button:hover{background:#D3E6FA}button:active{transform:scale(.96)}
    button.pri{background:#F0612A;color:#fff}button.pri:hover{background:#DD5420}
    button:focus-visible{outline:2px solid #2A74D2;outline-offset:2px}
    .bar{height:3px;border-radius:2px;background:#E6F1FC;margin-top:10px;overflow:hidden}
    .bar i{display:block;height:100%;width:100%;background:#F0612A;transform-origin:left;animation:shrink linear forwards}
    @keyframes shrink{to{transform:scaleX(0)}}
    .scrim{inset:0;display:flex;align-items:center;justify-content:center;background:rgba(20,64,122,.58);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);animation:fade .25s}
    @keyframes fade{from{opacity:0}}
    .card{width:min(380px,calc(100vw - 32px));text-align:center;background:rgba(255,255,255,.95);border-radius:26px;padding:26px 24px 22px;box-shadow:0 30px 80px -20px rgba(10,30,70,.6);animation:in .3s cubic-bezier(.2,.9,.3,1.2)}
    .card .big{width:150px;height:150px;margin:-6px auto 4px}
    .card p{font-family:"Bodi Newsreader",Georgia,serif;font-weight:400;font-size:22px;line-height:1.25;letter-spacing:-.01em}
    .card .row{justify-content:center;margin-top:18px}
    .card small{display:block;margin-top:12px;font-size:12px;color:#5C7FA8;font-weight:400}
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
    host = shadow = null;
    document.querySelectorAll('[data-bodi-paused]').forEach((m) => delete m.dataset.bodiPaused);
  }

  function send(id, payload, auto) {
    try { chrome.runtime.sendMessage({ type: 'bubble-action', id, kind: payload.kind, auto: !!auto }); } catch (e) {}
  }

  async function show(p) {
    const bodi = await bodiP;
    clearTimers();
    mount();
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
      if (id === 'unlockStart') return startCooldown(p, b);
      send(id, p);
      hide();
    }));

    if (p.auto) {
      timers.push(setTimeout(() => { send(p.auto.id, p, true); hide(); }, p.auto.seconds * 1000));
    }
    if (p.ttl) timers.push(setTimeout(hide, p.ttl * 1000));
  }

  function startCooldown(p, btn) {
    send('unlockStart', p);
    let left = p.cooldown || 60;
    const sub = shadow.getElementById('sub');
    btn.disabled = true;
    btn.style.opacity = '.6';
    const paint = () => { btn.textContent = `Unlocking in ${left}s`; if (sub) sub.textContent = 'Last chance to change your mind.'; };
    paint();
    const iv = setInterval(() => {
      left -= 1;
      if (left <= 0) { clearInterval(iv); send('unlockNow', p); hide(); } else paint();
    }, 1000);
    timers.push(iv);
  }

  function pauseMedia() {
    document.querySelectorAll('video,audio').forEach((m) => { try { if (!m.paused) { m.dataset.bodiPaused = '1'; m.pause(); } } catch (e) {} });
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg && msg.type === 'show') { show(msg.payload).then(() => reply({ ok: true })); return true; }
    else if (msg && msg.type === 'hide') { hide(); reply({ ok: true }); }
    else if (msg && msg.type === 'ping') reply({ ok: !!host });
  });
})();
