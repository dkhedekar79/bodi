// Bodi's chat box. Alt+Space (Option+Space on a Mac) opens it, Esc closes it.
(function () {
  if (window.__bodiChatLoaded) return;
  window.__bodiChatLoaded = true;

  const HOST_ID = 'bodi-chat-5c1d';
  let host = null, shadow = null, input = null, list = null;
  const history = []; // {role, content}, kept while the page lives
  const bodiP = import(chrome.runtime.getURL('bodi/bodi.js')).then(async (m) => { await m.ready; return m; }).catch(() => null);
  let bodi = null;
  bodiP.then((m) => { bodi = m; });
  function setFace(moment) {
    const f = shadow && shadow.querySelector('.f');
    if (f && bodi) f.innerHTML = bodi.bodiHTML(moment, { size: 44 });
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function fonts() {
    if (document.getElementById('bodi-fonts-2')) return;
    const u = (f) => chrome.runtime.getURL('fonts/' + f);
    const st = document.createElement('style');
    st.id = 'bodi-fonts-2';
    st.textContent =
      `@font-face{font-family:"Bodi Sans";font-weight:400;src:url(${u('MonaSans-Regular.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Sans";font-weight:500;src:url(${u('MonaSans-Medium.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Sans";font-weight:600 700;src:url(${u('MonaSans-SemiBold.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Serif";font-weight:400;src:url(${u('YoungSerif-Regular.woff2')}) format("woff2")}` +
      `@font-face{font-family:"Bodi Mono";font-weight:400 700;src:url(${u('Compagnon-Medium.woff2')}) format("woff2")}`;
    (document.head || document.documentElement).appendChild(st);
  }

  const CSS = `
    :host{all:initial}*{box-sizing:border-box;margin:0}
    .wrap{position:fixed;z-index:2147483647;left:50%;top:14vh;transform:translateX(-50%);width:min(500px,calc(100vw - 24px));
      font-family:"Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;color:#F4F1EA;-webkit-font-smoothing:antialiased;
      background:rgba(22,27,39,.95);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-radius:20px;
      box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 40px 90px -20px rgba(0,0,0,.7);animation:in .24s cubic-bezier(.2,.9,.3,1.2);overflow:hidden}
    @keyframes in{from{opacity:0;transform:translateX(-50%) translateY(-10px) scale(.97)}}
    @keyframes bob{50%{transform:translateY(-2px)}}
    header{display:flex;align-items:center;gap:11px;padding:14px 16px 8px}
    header .f{width:40px;height:40px;border-radius:11px;background:linear-gradient(160deg,#2A3A62 0%,#18213A 60%,#121A2C 100%);box-shadow:inset 0 0 0 1px rgba(120,150,255,.28);overflow:hidden;padding-top:6px}.bodi-img{display:block;width:100%;height:100%;object-fit:contain;transform-origin:50% 100%;animation:bob 3.2s ease-in-out infinite}
    header b{font-family:"Bodi Serif","Young Serif",Georgia,serif;font-weight:400;font-size:21px;letter-spacing:-.01em}
    header small{margin-left:auto;color:#9BA2B1;font:500 10.5px/1.3 "Bodi Mono",ui-monospace,monospace;letter-spacing:.07em;text-transform:uppercase;text-align:right}
    .msgs{max-height:280px;overflow:auto;padding:6px 16px;display:flex;flex-direction:column;gap:8px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.15) transparent}
    .m{font-size:14px;line-height:1.5;padding:10px 13px;border-radius:14px;max-width:88%;white-space:pre-wrap;overflow-wrap:anywhere}
    .m.u{align-self:flex-end;background:#8BE3F0;color:#0E2430;border-bottom-right-radius:4px;font-weight:500}
    .m.b{align-self:flex-start;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);border-bottom-left-radius:4px}
    .m.wait{opacity:.6}
    .ask{align-self:flex-start;display:flex;gap:6px;flex-wrap:wrap}
    .ask button{height:32px;padding:0 12px}
    .ask button.alt{background:rgba(18,22,31,.4);color:#F4F1EA;box-shadow:inset 0 0 0 1px rgba(244,241,234,.22)}
    form{display:flex;gap:8px;padding:10px 12px 12px;border-top:1px solid rgba(255,255,255,.07);margin-top:6px}
    input{flex:1;font:400 14.5px "Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;color:#F4F1EA;border:0;background:rgba(10,13,20,.55);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);border-radius:11px;padding:0 14px;height:42px;outline:none}
    input:focus{box-shadow:inset 0 0 0 1.5px #8BE3F0}
    input::placeholder{color:#6F7687}
    button{font:600 13px/1 "Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;border:0;border-radius:11px;height:42px;padding:0 16px;background:#8BE3F0;color:#0E2430;cursor:pointer}
    button:hover{background:#B5EEF7}
    button:disabled{opacity:.5;cursor:default}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}
  `;

  function add(role, text, cls) {
    const d = document.createElement('div');
    d.className = 'm ' + (role === 'user' ? 'u' : 'b') + (cls ? ' ' + cls : '');
    d.textContent = text;
    list.appendChild(d);
    list.scrollTop = list.scrollHeight;
    return d;
  }

  function close() {
    if (host) host.remove();
    host = shadow = input = list = null;
  }

  function open() {
    fonts();
    host = document.createElement('div');
    host.id = HOST_ID;
    (document.body || document.documentElement).appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });
    const face = bodi ? bodi.bodiHTML('idle', { size: 44 }) : '';
    shadow.innerHTML = `<style>${CSS}</style><div class="wrap" role="dialog" aria-label="Chat with Bodi">
      <header><div class="f">${face}</div><b>Bodi</b><small>Esc to close</small></header>
      <div class="msgs" id="list" aria-live="polite"></div>
      <form id="f" autocomplete="off"><input id="q" placeholder="Ask me anything. Or: how long left" maxlength="800" aria-label="Message Bodi"><button type="submit">Send</button></form></div>`;
    list = shadow.getElementById('list');
    input = shadow.getElementById('q');
    if (!bodi) bodiP.then(() => setFace('idle'));
    if (!history.length) add('bodi', 'Hey. What do you need?');
    else history.forEach((m) => add(m.role === 'user' ? 'user' : 'bodi', m.content));
    shadow.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); send(); });
    // keep the page's keyboard shortcuts (YouTube's "k", Docs' hotkeys) from firing while typing
    ['keydown', 'keyup', 'keypress'].forEach((t) => host.addEventListener(t, (e) => {
      e.stopPropagation();
      if (t === 'keydown' && e.key === 'Escape') close();
    }));
    input.focus();
  }

  let busy = false;
  function send() {
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = '';
    busy = true;
    add('user', text);
    history.push({ role: 'user', content: text });
    const wait = add('bodi', '…', 'wait');
    setFace('chat-thinking');
    chrome.runtime.sendMessage({ type: 'chat-send', text, history: history.slice(-8) }, (res) => {
      busy = false;
      setFace(res && res.reply ? 'idle' : 'error');
      const reply = (res && res.reply) || 'I lost my train of thought. Try me again in a minute.';
      history.push({ role: 'assistant', content: reply });
      if (list && wait.isConnected) { wait.textContent = reply; wait.classList.remove('wait'); list.scrollTop = list.scrollHeight; }
      if (res && res.confirm && list) askFirst(res.confirm);
      if (input) input.focus();
    });
  }

  // The first time Bodi does a kind of action, he asks. "Just do it from now on" remembers that kind.
  function askFirst(c) {
    add('bodi', c.text);
    const row = document.createElement('div');
    row.className = 'ask';
    [['Yes', 'once', ''], ['Just do it from now on', 'always', 'alt'], ['No', 'no', 'alt']].forEach(([label, consent, cls]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; if (cls) b.className = cls;
      b.addEventListener('click', () => {
        row.remove();
        chrome.runtime.sendMessage({ type: 'run-action', name: c.name, args: c.args, consent }, (r) => {
          const text = (r && r.reply) || 'That did not work. Nothing was changed.';
          history.push({ role: 'assistant', content: text });
          if (list) add('bodi', text);
        });
      });
      row.appendChild(b);
    });
    list.appendChild(row);
    list.scrollTop = list.scrollHeight;
  }

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg && msg.type === 'chat-toggle') { if (host && host.isConnected) close(); else open(); reply({ ok: true }); }
  });
})();
