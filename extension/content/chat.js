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
    :host{all:initial}*{box-sizing:border-box;margin:0}
    .wrap{position:fixed;z-index:2147483647;left:50%;top:14vh;transform:translateX(-50%);width:min(460px,calc(100vw - 24px));
      font-family:"Bodi Inter",Inter,-apple-system,"Segoe UI",system-ui,sans-serif;color:#14407A;-webkit-font-smoothing:antialiased;
      background:rgba(255,255,255,.95);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-radius:22px;
      box-shadow:0 0 0 .5px rgba(20,64,122,.2),0 28px 70px -16px rgba(20,64,122,.55);animation:in .24s cubic-bezier(.2,.9,.3,1.2);overflow:hidden}
    @keyframes in{from{opacity:0;transform:translateX(-50%) translateY(-10px) scale(.97)}}
    @keyframes bob{50%{transform:translateY(-2px)}}
    header{display:flex;align-items:center;gap:10px;padding:12px 16px 4px}
    header .f{width:44px;height:44px;margin:-4px 0}.bodi-img{display:block;width:100%;height:100%;object-fit:contain;transform-origin:50% 100%;animation:bob 3.2s ease-in-out infinite}
    header b{font-family:"Bodi Newsreader",Georgia,serif;font-weight:400;font-size:20px;letter-spacing:-.01em}
    header small{margin-left:auto;color:#5C7FA8;font-size:11.5px}
    .msgs{max-height:260px;overflow:auto;padding:4px 16px;display:flex;flex-direction:column;gap:8px}
    .m{font-size:14px;line-height:1.45;padding:9px 12px;border-radius:14px;max-width:90%;white-space:pre-wrap;overflow-wrap:anywhere}
    .m.u{align-self:flex-end;background:#F0612A;color:#fff;border-bottom-right-radius:4px}
    .m.b{align-self:flex-start;background:#E6F1FC;border-bottom-left-radius:4px}
    .m.wait{opacity:.6}
    .ask{align-self:flex-start;display:flex;gap:6px;flex-wrap:wrap}
    .ask button{padding:8px 12px}
    .ask button.alt{background:#E6F1FC;color:#14407A}
    form{display:flex;gap:8px;padding:10px 12px 12px}
    input{flex:1;font:400 14.5px "Bodi Inter",Inter,system-ui,sans-serif;color:#14407A;border:1px solid rgba(20,64,122,.2);background:#fff;border-radius:999px;padding:11px 16px;outline:none}
    input:focus{border-color:#2A74D2;box-shadow:0 0 0 3px rgba(42,116,210,.18)}
    input::placeholder{color:#8FA7C4}
    button{font:600 13px/1 "Bodi Inter",Inter,system-ui,sans-serif;border:0;border-radius:999px;padding:0 16px;background:#F0612A;color:#fff;cursor:pointer}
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
