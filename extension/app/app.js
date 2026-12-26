// The Bodi app shell: sidebar, routing, the live clock. Each place is its own module in views/,
// loaded when you open it. A view exports { render(root, params), tick?(root), leave?() }.
import { $, S, esc, clock, loadAll, tickSnap, sprite } from './state.js';
import { hydrateIcons } from '../shared/icons.js';
import { openSite } from '../lib/site.js';

const VIEWS = ['home', 'focus', 'recap', 'setup', 'insights', 'memory', 'rules', 'settings'];
const NAV_OF = { recap: 'focus' };
let current = null, currentName = '', mods = {};

async function viewModule(name) {
  if (!mods[name]) { try { mods[name] = await import(`./views/${name}.js`); } catch (e) { console.error(e); mods[name] = { render: (root) => { root.innerHTML = '<div class="empty">This part of Bodi is still being built.</div>'; } }; } }
  return mods[name];
}

async function route() {
  const [raw, qs] = location.hash.replace(/^#/, '').split('?');
  let name = VIEWS.includes(raw) ? raw : 'settings';
  if (current && current.leave) current.leave();
  currentName = name;
  document.querySelectorAll('#nav a').forEach((a) => (a.dataset.v === (NAV_OF[name] || name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.body.dataset.view = name;
  const root = $('view');
  root.classList.remove('in'); void root.offsetWidth; root.classList.add('in');
  current = await viewModule(name);
  if (name !== currentName) return; // the hash changed while loading
  await current.render(root, new URLSearchParams(qs || ''));
  hydrateIcons(root);
  $('main').scrollTop = 0; window.scrollTo(0, 0);
}
export const rerender = async () => { if (current) { await current.render($('view'), new URLSearchParams(location.hash.split('?')[1] || '')); hydrateIcons($('view')); } };
window.bodiRerender = rerender;

function sideNow() {
  const s = S.snap; if (!s) return;
  const b = s.block;
  const left = b ? (b.paused ? b.leftMs : Math.max(0, b.leftMs - (Date.now() - S.snapAt))) : 0;
  $('nav-timer').hidden = !b; if (b) $('nav-timer').textContent = clock(left);
  const html = b
    ? `<div class="sn-k"><i class="dot ${b.paused ? '' : 'on'}"></i>${b.paused ? 'Paused' : 'Locked in'}</div><b class="sn-t">${esc(b.task)}</b><div class="bar"><i style="width:${Math.min(100, 100 - (left / (b.length * 60000)) * 100)}%"></i></div>`
    : `<div class="sn-k"><i class="dot ${s.off ? 'off' : ''}"></i>${s.off ? 'Off task' : 'Not locked in'}</div><b class="sn-t">${s.streak} day streak</b><a class="btn sm pri wide" href="#settings" data-site="home">Lock in</a>`;
  if ($('side-now').dataset.k !== html) { $('side-now').innerHTML = html; $('side-now').dataset.k = html; }
}

// Home, Focus and Progress are on the website now.
addEventListener('click', (e) => { const a = e.target.closest('a[data-site]'); if (a) { e.preventDefault(); openSite(a.dataset.site); } });
addEventListener('hashchange', route);
hydrateIcons(document);
(async () => {
  sprite('logo', 34).then((h) => ($('logo').innerHTML = h));
  await loadAll();
  if (!S.onboarded && !location.hash) { location.href = chrome.runtime.getURL('onboard/onboard.html'); return; }
  await route(); sideNow();
  setInterval(async () => {
    const had = !!(S.snap && S.snap.block);
    await tickSnap(); sideNow();
    const has = !!(S.snap && S.snap.block);
    if (had && !has) { await loadAll(); if (currentName === 'focus' || currentName === 'home') { location.hash = 'recap'; return; } }
    if (!had && has && currentName === 'home') { location.hash = 'focus'; return; }
    if (current && current.tick) current.tick($('view'));
  }, 1000);
  setInterval(async () => { await loadAll(); if (current && current.refresh) current.refresh($('view')); }, 8000);
})();
