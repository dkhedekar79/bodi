const q = new URLSearchParams(location.search);
const site = (q.get('site') || 'that site').replace(/[^a-z0-9.-]/gi, '');
const until = +q.get('until') || 0;
const id = +q.get('id');
document.getElementById('face').innerHTML = BodiFace.svg('lock', { size: 96 });
const left = () => Math.max(1, Math.ceil((until - Date.now()) / 60000));
document.getElementById('t').textContent = `${site} is blocked.`;
document.getElementById('s').textContent = `You asked me to. ${left()} ${left() === 1 ? 'minute' : 'minutes'} to go.`;
document.getElementById('back').addEventListener('click', () => { if (history.length > 1) history.back(); else window.close(); });
let started = false;
document.getElementById('let').addEventListener('click', () => {
  if (started) return; started = true;
  const b = document.getElementById('let'); b.disabled = true;
  let n = 60;
  const iv = setInterval(() => {
    b.textContent = `Unlocking in ${n}s`; n -= 1;
    if (n < 0) { clearInterval(iv); chrome.runtime.sendMessage({ type: 'unblock-rule', id }, () => { location.href = 'https://' + site; }); }
  }, 1000);
  b.textContent = 'Unlocking in 60s';
});
