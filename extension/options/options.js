import '../bodi/bodi.js';
import { DEFAULT_SETTINGS, DEFAULT_ALLOWLIST, cleanList, dayKey } from '../lib/core.js';
import { refreshUsage } from '../lib/ai.js';
import { getToken, isConnected } from '../lib/google.js';
import { track } from '../lib/track.js';
const $ = (id) => document.getElementById(id);
let settings = { ...DEFAULT_SETTINGS };
let t;

function flash() {
  $('saved').textContent = 'Saved.';
  clearTimeout(t); t = setTimeout(() => ($('saved').textContent = ''), 1500);
}
async function save(patch) {
  settings = { ...settings, ...patch };
  await chrome.storage.local.set({ settings });
  flash();
}
function paint() {
  document.querySelectorAll('input[name=mode]').forEach((r) => (r.checked = r.value === settings.mode));
  $('list').value = settings.blocklist.join('\n');
  $('checkin').value = settings.checkinMinutes;
  $('ai-on').checked = !!settings.aiEnabled;
  $('share').checked = settings.shareUsage !== false;
  $('chat-act').checked = settings.chatActivity !== false;
  $('allow').value = (settings.allowlist || DEFAULT_ALLOWLIST).join('\n');
}

async function paintUsage() {
  const { aiQuota } = await chrome.storage.local.get('aiQuota');
  const q = aiQuota && aiQuota.day === dayKey(Date.now()) ? aiQuota : { used: 0, limit: 20 };
  $('ai-usage').textContent = `AI checks used today: ${q.used} of ${q.limit}`;
}

(async () => {
  const d = await chrome.storage.local.get('settings');
  settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
  paint();
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => save({ mode: r.value })));
  $('list').addEventListener('change', () => save({ blocklist: cleanList($('list').value.split('\n')) }).then(paint));
  $('checkin').addEventListener('change', () => {
    const n = Math.min(120, Math.max(5, +$('checkin').value || 25));
    save({ checkinMinutes: n }).then(paint);
  });
  $('chat-act').addEventListener('change', () => save({ chatActivity: $('chat-act').checked }));
  $('share').addEventListener('change', () => save({ shareUsage: $('share').checked }));
  $('ai-on').addEventListener('change', () => save({ aiEnabled: $('ai-on').checked }));
  $('allow').addEventListener('change', () => save({ allowlist: cleanList($('allow').value.split('\n')) }).then(paint));
  $('allow-reset').addEventListener('click', () => save({ allowlist: null }).then(paint));
  const paintG = async () => { $('g-state').textContent = (await isConnected()) ? 'Connected.' : 'Not connected.'; };
  paintG();
  $('g-connect').addEventListener('click', async () => {
    try { await getToken(true); track('google_connected'); } catch (e) { $('g-state').textContent = "Couldn't connect. Try again."; return; }
    paintG();
  });
  await paintUsage();
  refreshUsage().then(paintUsage).catch(() => {}); // asks the server for the real count, if it's set up
  chrome.storage.onChanged.addListener((c) => { if (c.aiQuota) paintUsage(); });
  $('reset').addEventListener('click', () => save({ blocklist: DEFAULT_SETTINGS.blocklist }).then(paint));
})();
