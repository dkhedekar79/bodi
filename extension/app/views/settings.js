// Settings: Bodi on your screen, smart help, Google, privacy, your data. Everything the old options page had,
// rebuilt natively (no iframe).
import { $, S, saveSettings, toast, store, loadAll, pro } from '../state.js';
import { planLabel, getPlan, UPGRADE_URL } from '../../lib/plan.js';
import { dayKey } from '../../lib/core.js';
import { refreshUsage } from '../../lib/ai.js';
import { getToken, isConnected } from '../../lib/google.js';
import { track } from '../../lib/track.js';
import { icon } from '../../shared/icons.js';

const saved = () => toast('Saved.');
const toggle = (id, title, sub, on) => `<label class="toggle"><span><b>${title}</b><small>${sub}</small></span><input type="checkbox" id="${id}" ${on ? 'checked' : ''}></label>`;

export async function render(root) {
  const s = S.settings;
  const key = await chrome.commands.getAll().then((c) => (c.find((x) => x.name === 'open-chat') || {}).shortcut || '').catch(() => '');
  root.innerHTML = `
  <header class="vh"><div><span class="eyebrow">Settings</span><h1>Make him yours.</h1><p>How Bodi shows up, what he's allowed to look at, and your data.</p></div></header>
  <section class="set-sec"><div><h2>Your plan</h2><p>Free is yours for good. Pro is where I get to know you.</p></div><div class="card">
    <div class="plan-card"><div><span class="label">You're on</span><br><b id="p-name">${planLabel(S.plan)}</b></div>${pro() && S.plan.plan !== 'trial' ? '' : `<a class="btn pri" href="${UPGRADE_URL}" target="_blank" rel="noopener" id="p-up">${S.plan.plan === 'trial' ? 'Keep Pro' : 'See Pro'}</a>`}</div>
    <div class="meters" id="p-meters"></div>
    <p class="hint" style="margin-top:12px">${pro() ? 'Unlimited Lock-ins, setups, chat, redirect and lock, scheduled blocks, recipes and everything I learn about you.' : 'Free: unlimited Lock-ins and blocking, 1 setup and 10 messages a day, page checks, your last 7 days. Resets every day.'}</p>
  </div></section>
  <section class="set-sec"><div><h2>Bodi on screen</h2><p>The little guy in the corner of every page.</p></div><div class="card">
    ${toggle('c-on', 'Show Bodi on every page', 'Drag him anywhere. Hover for today\'s numbers. Click to chat.', s.companion !== false)}
    <div class="fl"><span>When nothing is due, he checks in</span><select id="c-nudge" class="field" style="max-width:300px"><option value="off">Never</option><option value="gentle">Gently (every 90 min)</option><option value="normal">Normally (every 45 min)</option><option value="pushy">A lot (every 20 min)</option></select></div>
    <div class="row hint">${icon('chat', 15)} Talk to Bodi from any page: ${key ? `<kbd>${key}</kbd>` : 'no shortcut set'} · <a href="#" id="c-keys">Change shortcut</a></div>
  </div></section>
  <section class="set-sec"><div><h2>Smart help</h2><p>AI that runs on Bodi's server, with a daily cap so it stays cheap and private.</p></div><div class="card">
    ${toggle('ai-on', 'Check pages I\'m unsure about', 'For a page on neither list, Bodi sends your task, the page address, its title and the first 500 characters to his server, once per page, to ask if it\'s on task. Never private windows, mail, banking or messaging.', !!s.aiEnabled)}
    <div class="meter"><span id="ai-usage">AI checks used today: 0 of 30</span><div class="bar"><i id="ai-bar"></i></div></div>
    ${toggle('c-vision', 'Look at a small screenshot when a page is a toss-up', 'Only when the title and text can\'t tell. At most 5 a day, never kept.', !!s.visionOn)}
  </div></section>
  <section class="set-sec"><div><h2>Google</h2><p>So Set up can make your docs.</p></div><div class="card">
    <div class="row"><span style="color:var(--ink2)">${icon('google', 18)}</span><div class="grow" style="flex:1"><b>Google Drive</b><br><small class="hint" id="g-state">Checking…</small></div><button id="g-connect" class="btn sm">Connect</button></div>
    <p class="hint">Bodi can only see and change files he creates. Nothing else in your Drive.</p>
  </div></section>
  <section class="set-sec"><div><h2>Privacy</h2><p>What leaves this browser, and when.</p></div><div class="card">
    ${toggle('chat-act', 'Let chat see where my time went', 'Chat gets a one-line summary like "docs.google.com 42m" so he can talk about your day. Never page addresses or what\'s on a page.', s.chatActivity !== false)}
    ${toggle('share', 'Share anonymous usage', 'Things like "a block was started". Tied to a random install ID. Never sites, addresses or page text. <a href="https://daiwikkhedekar.me/bodi/privacy.html" target="_blank" rel="noopener">Privacy page</a>', s.shareUsage !== false)}
  </div></section>
  <section class="set-sec"><div><h2>Start over</h2><p>Run the welcome again, or wipe everything.</p></div><div class="card">
    <div class="row"><a class="btn sm" href="../onboard/onboard.html">${icon('sparkle', 14)}Run the welcome again</a><button class="btn sm danger" id="wipe-all">${icon('trash', 14)}Delete everything Bodi knows</button></div>
  </div></section>`;
  $('c-nudge').value = s.nudgeLevel || 'normal';
  const bindT = (id, k) => $(id).addEventListener('change', async () => { await saveSettings({ [k]: $(id).checked }); saved(); });
  bindT('c-on', 'companion'); bindT('ai-on', 'aiEnabled'); bindT('c-vision', 'visionOn'); bindT('chat-act', 'chatActivity'); bindT('share', 'shareUsage');
  $('c-nudge').addEventListener('change', async () => { await saveSettings({ nudgeLevel: $('c-nudge').value }); saved(); });
  $('c-keys').addEventListener('click', (e) => { e.preventDefault(); chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); });
  const paintG = async () => { const on = await isConnected().catch(() => false); $('g-state').textContent = on ? 'Connected' : 'Not connected'; $('g-connect').textContent = on ? 'Reconnect' : 'Connect'; };
  paintG();
  $('g-connect').addEventListener('click', async () => { try { await getToken(true); track('google_connected'); toast('Google connected.'); } catch (e) { $('g-state').textContent = "Couldn't connect. Try again."; return; } paintG(); });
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
