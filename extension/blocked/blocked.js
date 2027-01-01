// Bodi's page in place of a site he keeps shut. It only shows and asks: background.js decides what is shut, and checks every yes.
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const wanted = /^https?:\/\//.test(location.hash.slice(1)) ? location.hash.slice(1) : `https://${(q.get('site') || '').replace(/[^a-z0-9.:-]/gi, '')}/`;
const send = (type, more = {}) => chrome.runtime.sendMessage({ type, url: wanted, ...more }).catch(() => null);
const minutes = (n) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;
let info = null, mode = 'first', said = ''; // said: the first reason, while he's asking about it

function show(id) {
  for (const x of ['first', 'ask', 'answer']) $(x).hidden = x !== id;
  $('note').hidden = true;
  mode = id;
}
function say(title, moment, ...sub) {
  $('title').textContent = title;
  $('sub').replaceChildren(...sub);
  $('sprite').setAttribute('moment', moment);
}
const bold = (text, cls) => Object.assign(document.createElement('b'), { textContent: text, className: cls || '' });
function buttons(...list) {
  $('answer').replaceChildren(...list.map(([label, run, primary]) => {
    const b = Object.assign(document.createElement('button'), { className: `btn lg ${primary ? 'pri' : 'soft'}`, textContent: label });
    b.addEventListener('click', () => { b.disabled = true; run(b); });
    return b;
  }));
  show('answer');
}
function note(text) { $('note').textContent = text; $('note').hidden = false; }

const back = () => send('pass-back');
const open = async () => { const r = await send('pass-open'); if (!r || !r.ok) refresh(true); };
const leftText = () => {
  if (info.paused) return ['Your block is on pause.'];
  if (info.stopwatch) return info.kind === 'page' && info.task ? ['That page didn’t look like part of ', bold(info.task), '.']
    : info.task ? ['You’re on ', bold(info.task), ' until you end it.'] : ['It opens when you end your session.'];
  const n = Math.max(1, Math.ceil((info.until - Date.now()) / 60000));
  if (info.kind === 'page' && info.task) return ['That page didn’t look like part of ', bold(info.task), '. ', bold(minutes(n), 'num'), ' to go.'];
  return info.kind === 'asked' ? ['You asked me to keep it shut for another ', bold(minutes(n), 'num'), '.']
    : info.task ? ['You’re on ', bold(info.task), ' for another ', bold(minutes(n), 'num'), '.'] : [bold(minutes(n), 'num'), ' to go.'];
};

function first() {
  document.title = `${info.name} is shut · Bodi`;
  if (info.offer) return answered({ ...info.offer, ok: true });
  if (info.ended) {
    const strayed = info.ended.why === 'strayed';
    say(strayed ? 'That wasn’t what you said.' : 'Time’s up.', strayed ? 'lock' : 'idle', ...(strayed ? ['You came for ', bold(info.ended.want), ', so I’ve shut it.'] : ['Hope you got what you came for.']));
  } else say(`${info.name} can wait.`, 'lock', ...leftText());
  $('need').textContent = info.ended ? (info.ended.why === 'strayed' ? 'Ask again' : 'I need a bit longer') : 'I need it for something';
  $('need').hidden = info.final;
  show('first');
  if (info.final) note('You’ve had two noes on this one, so it stays shut until the time’s up.');
}

const EXAMPLE = [[/youtube|vimeo|twitch/, 'The Stripe webhooks tutorial'], [/reddit|stackoverflow|quora/, 'That thread about the login bug'], [/instagram|facebook|discord|x\.com|twitter|linkedin|snapchat|telegram|whatsapp/, 'Reply to Sam about Friday'], [/amazon|ebay/, 'Check when my parcel comes']];
function ask(question) {
  if (!question) { said = ''; say(`What’s on ${info.name}?`, 'speaking', 'Tell me and I’ll decide.'); }
  $('want-l').textContent = question ? 'Your answer' : 'What do you need it for?';
  $('want').placeholder = question ? '' : EXAMPLE.find(([r]) => r.test(wanted.split('/')[2]))?.[1] || 'One specific thing';
  $('want').value = '';
  $('send').textContent = question ? 'Answer' : 'Ask Bodi';
  show('ask');
  $('want').focus();
}
function answered(r) {
  if (r.open) return refresh(true);
  if (r.answer === 'question') { say(r.line, 'speaking'); return ask(true); }
  if (r.answer === 'no') {
    say(r.line, 'lock', ...leftText());
    const want = said;
    buttons(['Back to work', back, true], ...(want ? [['Save it for later', async (b) => { await chrome.runtime.sendMessage({ type: 'today-add', text: want.replace(/[\n;,]+/g, ' ') }).catch(() => {}); b.textContent = 'On your list'; }]] : []), ...(r.final ? [] : [['Try once more', () => ask()]]));
    if (r.final) note('That’s two noes, so it stays shut until the time’s up.');
  } else {
    say(r.line, 'agreed', bold(minutes(r.minutes), 'num'), ' for ', bold(r.want), '.');
    buttons([`Open ${info.name}`, open, true], ...(r.answer === 'less' ? [['I need longer', () => ask()]] : []), ['Never mind', back]);
    note('The clock starts when you go in. Stick to what you said and I’ll leave you to it.');
  }
  $('title').focus();
}

$('back').addEventListener('click', back);
$('never').addEventListener('click', back);
$('need').addEventListener('click', () => ask());
$('want').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('ask').requestSubmit(); } });
$('ask').addEventListener('submit', async (e) => {
  e.preventDefault();
  const want = $('want').value.trim();
  if (!want || $('send').disabled) return;
  $('send').disabled = true; $('send').textContent = 'Thinking…';
  document.body.classList.add('asking');
  const r = await send('pass-ask', { want, minutes: +new FormData($('ask')).get('min') });
  document.body.classList.remove('asking');
  $('send').disabled = false; $('send').textContent = 'Ask Bodi';
  if (!r || !r.ok) { say('I didn’t catch that.', 'error', 'Try sending it again.'); return; }
  said = said ? `${said}, ${want}` : want;
  answered(r);
});

/** The page can sit open for a while, so the time left and "it's open again" keep up. */
async function refresh(force) {
  const next = await send('pass-info');
  if (!next || !next.ok) return;
  const was = info;
  info = next;
  if (next.open) {
    if (was && was.open && !force) return;
    say(`${next.name} is open again.`, 'agreed', 'Go ahead.');
    buttons([`Open ${next.name}`, open, true], ['Back to work', back]);
  } else if (force || !was || was.open) first();
  else if (mode === 'first' && !next.ended) $('sub').replaceChildren(...leftText());
}
// A website could try to sit this page in a frame and have you press things you can't see.
if (window.top === window) {
  document.body.hidden = false;
  refresh(true);
  setInterval(() => refresh(), 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
