// Two jobs. On Bodi's own site: lets the site see the extension, pair it and edit its lists.
// On every page: shows the yes/no card when Bodi wants to close tabs, and tells him what the page is about when he asks.
(function () {
  const alive = () => { try { return !!chrome.runtime.id; } catch (e) { return false; } };
  if (window.top !== window || !alive() || (window.__bodiBridge && window.__bodiBridge())) return;
  window.__bodiBridge = alive;
  const send = async (m) => { try { return await chrome.runtime.sendMessage(m); } catch (e) { return null; } };

  // ---------- Bodi's site ----------
  // The background checks the sender's address again, so a page that fakes these messages gets nowhere.
  chrome.storage.local.get(['webUrl', 'pairing']).then(({ webUrl, pairing }) => {
    if (!webUrl || location.origin !== webUrl) return;
    const root = document.documentElement;
    const mark = (p) => { root.dataset.bodiPaired = p ? '1' : '0'; };
    mark(pairing);
    root.dataset.bodiExtension = chrome.runtime.getManifest().version;
    chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.pairing) mark(c.pairing.newValue); });
    window.addEventListener('message', async (e) => {
      const d = e.data;
      if (!alive() || e.source !== window || e.origin !== location.origin || !d || d.source !== 'bodi-site') return;
      const m = d.type === 'pair' ? { type: 'cloud:pair', code: String(d.code || '').slice(0, 64) }
        : d.type === 'poll' || d.type === 'sync_session' ? { type: 'cloud:poll' }
        : d.type === 'get_settings' ? { type: 'cloud:settings' }
        : d.type === 'set_settings' ? { type: 'cloud:settings', settings: d.settings || {} }
        : d.type === 'planner' ? { type: 'cloud:planner', request: d.request || {} }
        : d.type === 'recent_actions' ? { type: 'cloud:recent' } : null;
      if (!m) return;
      const r = await send(m);
      window.postMessage({ source: 'bodi-extension', id: d.id, ok: !!(r && r.ok), data: r && r.data, error: r && r.ok ? undefined : (r && r.error) || 'Reload the page to reconnect Bodi.' }, location.origin);
    });
  });

  // ---------- what this page is about ----------
  const text = (sel) => { const el = document.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim().slice(0, 200) : ''; };
  function page() {
    const u = new URL(location.href);
    const q = ['search_query', 'q', 'query', 'keyword'].map((k) => u.searchParams.get(k)).find(Boolean) || '';
    const desc = document.querySelector('meta[name="description"]');
    return { host: u.hostname.replace(/^www\./, ''), title: document.title.slice(0, 200), query: q.slice(0, 200), heading: text('h1'),
      channel: /(^|\.)youtube\.com$/.test(u.hostname) ? text('ytd-watch-metadata ytd-channel-name a') : '', description: ((desc && desc.content) || '').slice(0, 300) };
  }

  // ---------- the yes/no card ----------
  let card = null;
  function show(a) {
    if (card && a && card.id === a.id) return;
    if (card) card.remove();
    card = null;
    if (!a || !a.id || a.expiresAt <= Date.now()) return;
    const host = document.createElement('div');
    host.id = 'bodi-approval-4b7';
    const root = host.attachShadow({ mode: 'closed' }); // the page can't press the buttons
    root.innerHTML = `<style>
      :host{all:initial}*{box-sizing:border-box;margin:0}
      section{position:fixed;z-index:2147483647;top:18px;left:50%;transform:translateX(-50%);width:min(390px,calc(100vw - 24px));padding:18px;border-radius:18px;
        font:400 14px/1.5 "Bodi Sans","Mona Sans",-apple-system,"Segoe UI",system-ui,sans-serif;color:#0E1B2E;background:#fff;
        border:1px solid #C3D0DF;box-shadow:0 14px 40px #0E1B2E33}
      b{font-size:16px;font-weight:600}p{margin:6px 0 14px;color:#3B4B62;overflow-wrap:anywhere}
      div{display:flex;gap:8px;align-items:center}small{margin-left:auto;color:#56667D;font-size:12px}
      button{font:600 13px/1 inherit;font-family:inherit;border:0;border-radius:11px;height:38px;padding:0 14px;cursor:pointer;background:#fff;color:#0E1B2E;box-shadow:inset 0 0 0 1px #C3D0DF}
      .y{background:#1668F0;color:#fff;box-shadow:none}button:focus-visible{outline:2px solid #1668F0;outline-offset:2px}
    </style><section role="alertdialog" aria-label="Bodi wants to close tabs"><b>Okay to close these?</b><p></p>
      <div><button class="y">Yes, close them</button><button class="n">No, keep them</button><small></small></div></section>`;
    root.querySelector('p').textContent = a.text;
    const left = root.querySelector('small');
    const remove = () => { clearInterval(clock); host.remove(); if (card && card.id === a.id) card = null; };
    const tick = () => { const s = Math.ceil((a.expiresAt - Date.now()) / 1000); if (s <= 0) remove(); else left.textContent = `${s}s`; };
    const clock = setInterval(tick, 1000);
    for (const [sel, approved] of [['.y', true], ['.n', false]]) {
      root.querySelector(sel).addEventListener('click', (e) => { if (!e.isTrusted) return; send({ type: 'cloud:approval-answer', id: a.id, approved }); remove(); });
    }
    root.addEventListener('keydown', (e) => e.stopPropagation());
    card = { id: a.id, remove };
    document.documentElement.appendChild(host);
    tick();
  }
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== chrome.runtime.id || !m) return;
    if (m.type === 'cloud:approval') show(m.approval);
    else if (m.type === 'bodi:page') reply(page());
  });
  // A tab opened while Bodi is waiting gets the question too.
  send({ type: 'cloud:approval-get' }).then((r) => { if (r && r.ok && r.data) show(r.data); });
})();
