import { DEFAULT_SETTINGS, cleanList } from '../lib/core.js';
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
}

(async () => {
  $('face').innerHTML = BodiFace.svg('watch', { size: 64 });
  const d = await chrome.storage.local.get('settings');
  settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
  paint();
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => save({ mode: r.value })));
  $('list').addEventListener('change', () => save({ blocklist: cleanList($('list').value.split('\n')) }).then(paint));
  $('checkin').addEventListener('change', () => {
    const n = Math.min(120, Math.max(5, +$('checkin').value || 25));
    save({ checkinMinutes: n }).then(paint);
  });
  $('reset').addEventListener('click', () => save({ blocklist: DEFAULT_SETTINGS.blocklist }).then(paint));
})();
