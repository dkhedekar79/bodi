import '../bodi/bodi.js';
import { outlineToText } from '../lib/core.js';
const $ = (id) => document.getElementById(id);
let essay = null;

function show(id) { ['empty', 'working', 'error', 'ready'].forEach((k) => ($(k).hidden = k !== id)); }

function render() {
  const e = essay;
  $('sprite').setAttribute('moment', !e ? 'idle' : e.status === 'ready' ? 'recipe-saved' : e.status === 'error' ? 'error' : 'ai-thinking');
  $('sub').textContent = e ? e.task : '';
  $('undo').hidden = !(e && e.batch);
  if (e && e.batch) {
    const bits = [];
    if (e.docId) bits.push('made your doc');
    if (e.sources && e.sources.length) bits.push(`opened ${e.sources.length} ${e.sources.length === 1 ? 'source' : 'sources'}`);
    if (e.closed) bits.push(`closed ${e.closed} ${e.closed === 1 ? 'tab' : 'tabs'}`);
    if (e.blockStarted) bits.push('started a block');
    $('closedline').textContent = `I ${bits.join(', ') || 'set things up'}. One click undoes all of it.`;
  }
  if (!e) return show('empty');
  if (e.status === 'working') return show('working');
  if (e.status === 'error') { $('errline').textContent = e.line; return show('error'); }
  const o = e.outline;
  $('thesis').textContent = o.thesis;
  $('step').textContent = o.first_step;
  const ol = $('sections');
  ol.innerHTML = '';
  for (const s of o.sections) {
    const li = document.createElement('li');
    const h = document.createElement('h3'); h.textContent = s.heading;
    const ul = document.createElement('ul');
    for (const p of s.points) { const x = document.createElement('li'); x.textContent = p; x.style.counterIncrement = 'none'; ul.append(x); }
    li.append(h, ul); ol.append(li);
  }
  show('ready');
}

$('copy').addEventListener('click', async () => {
  const text = outlineToText(essay.outline, essay.task);
  try { await navigator.clipboard.writeText(text); $('copied').textContent = 'Copied. Paste it in your doc.'; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
    document.execCommand('copy'); ta.remove(); $('copied').textContent = 'Copied. Paste it in your doc.';
  }
  setTimeout(() => ($('copied').textContent = ''), 3000);
});
$('undobtn').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'undo-batch', batch: essay.batch });
  essay = { ...essay, closed: 0, batch: null, docId: null };
  await chrome.storage.local.set({ essay });
});

async function read() { essay = (await chrome.storage.local.get('essay')).essay || null; render(); }
chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c.essay) read(); });
read();
