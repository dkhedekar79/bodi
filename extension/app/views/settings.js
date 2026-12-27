// Settings: Bodi on your screen, smart help, Google, privacy, your data. Everything the old options page had,
// rebuilt natively (no iframe).
import { $, S, saveSettings, toast, store, loadAll, pro } from '../state.js';
import { planLabel, getPlan, UPGRADE_URL } from '../../lib/plan.js';
import { dayKey } from '../../lib/core.js';
import { refreshUsage } from '../../lib/ai.js';
import { getToken, isConnected } from '../../lib/google.js';
import { track } from '../../lib/track.js';
import { icon } from '../../shared/icons.js';
import { WEB_URL } from '../../lib/config.js';
import { openSite } from '../../lib/site.js';

const saved = () => toast('Saved.');
const toggle = (id, title, sub, on) => `<label class="toggle"><span><b>${title}</b><small>${sub}</small></span><input type="checkbox" id="${id}" ${on ? 'checked' : ''}></label>`;

export async function render(root) {
  const s = S.settings;
  const key = await chrome.commands.getAll().then((c) => (c.find((x) => x.name === 'open-chat') || {}).shortcut || '').catch(() => '');
  root.innerHTML = `
  <header class="vh"><div><h1>Make him yours.</h1><p>How Bodi shows up, what he's allowed to look at, and your data.</p></div></header>
  <section class="set-sec"><div><h2>Your plan</h2><p>Free is yours for good. Pro is where I get to know you.</p></div><div class="card">
    <div class="plan-card"><div><span class="label">You're on</span><br><b id="p-name">${planLabel(S.plan)}</b></div>${pro() && S.plan.plan !== 'trial' ? '' : `<a class="btn pri" href="${UPGRADE_URL}" target="_blank" rel="noopener" id="p-up">${S.plan.plan === 'trial' ? 'Keep Pro' : 'See Pro'}</a>`}</div>
    <div class="meters" id="p-meters"></div>
    <p class="hint" style="margin-top:12px">${pro() ? 'Unlimited Lock-ins, setups, chat, redirect and lock, scheduled blocks, recipes and everything I learn about you.' : 'Free: unlimited Lock-ins and blocking, 1 setup and 10 messages a day, page checks, your last 7 days. Resets every day.'}</p>
  </div></section>
  <section class="set-sec"><div><h2>Bodi on screen</h2><p>The little guy in the corner of every page.</p></div><div class="card">
    ${toggle('c-on', 'Show Bodi on every page', 'Drag him anywhere. Hover for today\'s numbers and the timer. Click to chat.', s.companion !== false)}
    <div class="fl"><span>When nothing is due, he checks in</span><select id="c-nudge" class="field" style="max-width:300px"><option value="off">Never</option><option value="gentle">Gently (every 90 min)</option><option value="normal">Normally (every 45 min)</option><option value="pushy">A lot (every 20 min)</option></select></div>
    <div class="row hint">${icon('chat', 15)} Talk to Bodi from any page: ${key ? `<kbd>${key}</kbd>` : 'no shortcut set'} · <a href="#" id="c-keys">Change shortcut</a></div>
  </div></section>
  <section class="set-sec"><div><h2>Smart help</h2><p>AI that runs on Bodi's server, with a daily cap so it stays cheap and private.</p></div><div class="card">
    ${toggle('ai-on', 'Check pages I\'m unsure about', 'For a page on neither list, Bodi sends your task, the page address, its title and the first 500 characters to his server, once per page, to ask if it\'s on task. Never private windows, mail, banking or messaging.', !!s.aiEnabled)}
    <div class="meter"><span id="ai-usage">AI checks used today: 0 of 30</span><div class="bar"><i id="ai-bar"></i></div></div>
  </div></section>
  <section class="set-sec" id="web-sec"><div><h2>Bodi's website</h2><p>Connect it and I can use the whole browser for you, and keep your history and groups in one place.</p></div><div class="card">
    <div id="w-off">
      <p>Copy this code, then paste it into the box on the website.</p>
      <div class="paircode"><code id="w-code">Getting a code…</code><button id="w-copy" class="btn pri sm">Copy</button></div>
      <div class="row" style="margin-top:12px"><a href="#" id="w-open" class="btn sm">Open the website</a></div>
      <div class="fl"><span>Website address</span><input id="w-url" class="field" type="url" inputmode="url" placeholder="https://" autocomplete="off" spellcheck="false"></div>
    </div>
    <div id="w-on" class="row" hidden><div style="flex:1"><b>Connected</b><br><small class="hint" id="w-site"></small></div><button id="w-disconnect" class="btn sm">Disconnect</button></div>
    <p class="hint" id="w-msg" role="status"></p>
    <p class="hint">When connected, the site gets your block names, times, breaks and the names of sites you drifted to. When you ask me to do something in Chrome, it also gets your request and what I read on the tabs I use for it. I always ask before closing tabs.</p>
  </div></section>
  <section class="set-sec" id="usage-sec" hidden><div><h2>AI usage</h2><p>What I've used on ElevenLabs through Bodi's website, by everyone on it.</p></div><div class="card">
    <table class="tbl" id="u-table"></table>
    <p class="hint" id="u-note" style="margin-top:10px"></p>
  </div></section>
  <section class="set-sec"><div><h2>Google</h2><p>So Set up can make your docs.</p></div><div class="card">
    <div class="row"><span style="color:var(--ink2)">${icon('google', 18)}</span><div class="grow" style="flex:1"><b>Google Drive</b><br><small class="hint" id="g-state">Checking…</small></div><button id="g-connect" class="btn sm">Connect</button></div>
    <p class="hint">Bodi can only see and change files he creates. Nothing else in your Drive.</p>
  </div></section>
  <section class="set-sec"><div><h2>Privacy</h2><p>What leaves this browser, and when.</p></div><div class="card">
    ${toggle('chat-act', 'Let chat see where my time went', 'Chat gets a one-line summary like "docs.google.com 42m" so he can talk about your day. Never page addresses or what\'s on a page.', s.chatActivity !== false)}
    ${toggle('share', 'Share anonymous usage', 'Things like "a block was started". Tied to a random install ID. Never sites, addresses or page text. <a href="https://www.usebodi.com/privacy.html" target="_blank" rel="noopener">Privacy page</a>', s.shareUsage !== false)}
  </div></section>
  <section class="set-sec"><div><h2>Something off?</h2><p>It goes to the person who makes Bodi.</p></div><div class="card">
    <div class="row"><button class="btn sm" id="tell">Tell Bodi what went wrong</button><small class="hint">Opens on Bodi's website. You choose whether my last few actions go with it.</small></div>
  </div></section>
  <section class="set-sec"><div><h2>Start over</h2><p>Run the welcome again, or wipe everything.</p></div><div class="card">
    <div class="row"><a class="btn sm" href="#settings" data-site="welcome">${icon('sparkle', 14)}Run the welcome again</a><button class="btn sm danger" id="wipe-all">${icon('trash', 14)}Delete everything Bodi knows</button></div>
  </div></section>`;
  $('c-nudge').value = s.nudgeLevel || 'normal';
  const bindT = (id, k) => $(id).addEventListener('change', async () => { await saveSettings({ [k]: $(id).checked }); saved(); });
  bindT('c-on', 'companion'); bindT('ai-on', 'aiEnabled'); bindT('chat-act', 'chatActivity'); bindT('share', 'shareUsage');
  $('c-nudge').addEventListener('change', async () => { await saveSettings({ nudgeLevel: $('c-nudge').value }); saved(); });
  $('c-keys').addEventListener('click', (e) => { e.preventDefault(); chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); });
  const paintG = async () => { const on = await isConnected().catch(() => false); $('g-state').textContent = on ? 'Connected' : 'Not connected'; $('g-connect').textContent = on ? 'Reconnect' : 'Connect'; };
  paintG();
  $('g-connect').addEventListener('click', async () => { try { await getToken(true); track('google_connected'); toast('Google connected.'); } catch (e) { $('g-state').textContent = "Couldn't connect. Try again."; return; } paintG(); });
  // Bodi's website: pairing with a one-time code
  const ask = async (type, extra = {}) => { const r = await chrome.runtime.sendMessage({ type, ...extra }); if (!r || !r.ok) throw new Error((r && r.error) || 'That did not work. Try again.'); return r.data; };
  const paintW = async () => {
    const w = await ask('cloud:state').catch(() => ({ paired: false, site: '' }));
    if (!$('w-on')) return;
    $('w-off').hidden = w.paired; $('w-on').hidden = !w.paired; $('w-site').textContent = w.site;
    if (!w.paired) ask('cloud:code').then((c) => { if ($('w-code')) $('w-code').textContent = c.code; }, () => {});
    if (!$('w-url').value) $('w-url').value = w.site;
  };
  paintW();
  // The site can claim the code while this page is open.
  const onPair = (c, area) => { if (!$('w-on')) chrome.storage.onChanged.removeListener(onPair); else if (area === 'local' && c.pairing) paintW(); };
  chrome.storage.onChanged.addListener(onPair);
  $('tell').addEventListener('click', async () => { const w = await ask('cloud:state').catch(() => null); chrome.tabs.create({ url: `${(w && w.site) || WEB_URL}/feedback` }); });
  const paintSpend = async () => {
    const u = await ask('cloud:usage').catch(() => null);
    if (!$('usage-sec')) return;
    $('usage-sec').hidden = !u;
    if (!u) return;
    const n = (x) => Math.round(x).toLocaleString(), usd = (x) => (x > 0 && x < 0.01 ? 'under $0.01' : `$${x.toFixed(2)}`);
    $('u-table').innerHTML = !u.available ? '' : `<tr><th></th><th>Requests</th><th>Tokens</th><th>Credits</th><th>Est. cost</th></tr>` +
      [['Today', u.today], ['Last 7 days', u.week], ['Last 30 days', u.month]].map(([l, s]) => `<tr><td>${l}</td><td>${n(s.requests)}</td><td>${n(s.tokensIn + s.tokensOut)}</td><td>${n(s.credits)}</td><td>${usd(s.usd)}</td></tr>`).join('');
    $('u-note').textContent = u.available ? "Cost is what ElevenLabs lists for these credits. If your plan already includes them, you don't pay it on top."
      : u.reason === 'key_cannot_read' ? "The website's ElevenLabs key isn't allowed to read usage. Give it Read access to ElevenAgents." : u.reason === 'not_configured' ? "ElevenLabs isn't set up on the website." : "Couldn't reach ElevenLabs just now.";
  };
  paintSpend();
  const w = (fn) => async (e) => { e.preventDefault(); $('w-msg').textContent = ''; try { await fn(); } catch (err) { $('w-msg').textContent = err.message; } paintW(); paintSpend(); };
  const setSite = async () => { const url = $('w-url').value.trim(); if (!url) throw new Error('Type the website address first.'); return ask('cloud:set-site', { url }); };
  $('w-url').addEventListener('change', w(async () => { await setSite(); toast('Saved.'); }));
  $('w-copy').addEventListener('click', w(async () => { await navigator.clipboard.writeText($('w-code').textContent); toast('Copied. Paste it on the website.'); }));
  $('w-open').addEventListener('click', w(async () => { await setSite(); await openSite('connect'); }));
  $('w-disconnect').addEventListener('click', w(async () => { await ask('cloud:unpair'); toast('Disconnected.'); }));
  const paintUsage = async () => { const { aiQuota } = await store.get('aiQuota'); const q = aiQuota && aiQuota.day === dayKey(Date.now()) ? aiQuota : { used: 0, limit: 30 }; if (!$('ai-usage')) return; $('ai-usage').textContent = `AI checks used today: ${q.used} of ${q.limit}`; $('ai-bar').style.width = `${Math.min(100, (q.used / (q.limit || 1)) * 100)}%`; };
  // Today's allowances, from the Worker's last /usage answer.
  const paintPlan = async () => {
    if (!$('p-meters')) return;
    const { aiUsage } = await store.get('aiUsage');
    const p = await getPlan(); S.plan = p; $('p-name').textContent = planLabel(p);
    if (!aiUsage || aiUsage.day !== dayKey(Date.now())) { $('p-meters').innerHTML = ''; return; }
    const row = (k, l) => { const used = aiUsage.used[k] || 0, lim = aiUsage.limits[k] || 0; return `<div class="meter"><span>${l}: ${used} of ${lim}</span><div class="bar"><i style="width:${Math.min(100, (used / (lim || 1)) * 100)}%"></i></div></div>`; };
    $('p-meters').innerHTML = row('setup', 'Setups today') + row('chat', 'Chat messages today') + row('classify', 'Page checks today');
  };
  paintPlan();
  paintUsage(); refreshUsage().then(() => { paintUsage(); paintPlan(); }).catch(() => {});
  $('wipe-all').addEventListener('click', async () => {
    if (!confirm("Delete all your stats, recaps, notes, recipes and settings from this browser? This can't be undone.")) return;
    await store.remove(['activity', 'stats', 'days', 'log', 'recaps', 'lastRecap', 'memoryNotes', 'hiddenNotes', 'setups', 'today', 'settings', 'essayProfile']);
    await loadAll(); toast('Everything is gone. Fresh start.'); render(root);
  });
}
