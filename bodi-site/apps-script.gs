/**
 * Bodi early backend: waitlist, users and lifetime pre-orders, on a Google Sheet.
 *
 * Setup (full steps in README.md):
 *   1. Paste this into Extensions → Apps Script on a new Google Sheet.
 *   2. Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
 *   3. Copy the web app URL into CONFIG.ENDPOINT in src/build.py's site config.
 *
 * Tabs it creates and keeps up to date:
 *   Events     raw log of every post from the page (one row per step, for funnel drop-off)
 *   Users      one row per email: plan, survey answers, invite code, referrals
 *   Clicks     one row per pricing button click (no email needed), to weigh demand per plan
 *
 * Script properties (Project Settings → Script properties):
 *   ADMIN_TOKEN   a long random string. Required for ?action=pilot. Leave it unset and that action stays locked.
 *   WORKER_KEY    optional, see "Rate limiting" below.
 *
 * Endpoints:
 *   POST (form-encoded)     stage=email|complete, email, plan, ...  → upserts the user, returns {ok,code,existing}
 *   POST (form-encoded)     stage=click, plan, page, ...             → logs a pricing click
 *   GET  ?action=status&code=abc123                                → {position,total,referrals,plan}
 *   GET  ?action=leaderboard                                       → top 10 by referrals (first names only)
 *   GET  ?action=counts                                            → {founding,lifetime}: how many people picked each limited plan
 *   GET  ?action=pilot&token=SECRET                                → CSV of people who said "yes" to testing with a real person (admin only)
 *   GET  (no params)                                               → health check text
 */

const EVENT_COLUMNS = [
  'received', 'stage', 'plan', 'email', 'name',
  'struggle', 'want', 'adhd', 'use', 'stake',
  'code', 'ref', 'utm_source', 'utm_medium', 'utm_campaign', 'referrer', 'at',
  'pilot'
];

const USER_COLUMNS = [
  'email', 'name', 'plan', 'code', 'ref', 'referrals',
  'struggle', 'want', 'adhd', 'use', 'stake',
  'utm_source', 'utm_medium', 'utm_campaign', 'referrer',
  'survey_done',
  'created', 'updated',
  'pilot'
];

const CLICK_COLUMNS = ['received', 'plan', 'page', 'cur', 'code', 'ref', 'utm_source', 'utm_medium', 'utm_campaign', 'referrer'];

const PLANS = ['free', 'founding', 'pro', 'lifetime'];

// Limited early-access plans. These match the numbers on the pricing page.
const CAPS = { founding: 500, lifetime: 200 };

// ---------- helpers ----------

function tab_(name, columns) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    // Reuse an empty default sheet for the first tab so the file stays tidy.
    const first = ss.getSheets()[0];
    sh = (first.getLastRow() === 0 && first.getName().indexOf('Sheet') === 0) ? first.setName(name) : ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(columns);
    sh.setFrozenRows(1);
  } else {
    // Sheets made by an older version: add any new columns to the end of the header row.
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    columns.filter(c => head.indexOf(c) === -1).forEach(c => sh.getRange(1, sh.getLastColumn() + 1).setValue(c));
  }
  return sh;
}

// Appends a row using the sheet's real header order, so older sheets with fewer or reordered columns still line up.
function appendByHeader_(sh, fn) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.appendRow(head.map(fn));
}

const clean_ = v => {
  const s = String(v == null ? '' : v).slice(0, 500);
  // Stop formulas being injected into the sheet.
  return /^[=+\-@]/.test(s) ? "'" + s : s;
};

const validEmail_ = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '') && String(e).length <= 254;

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function readUsers_() {
  const sh = tab_('Users', USER_COLUMNS);
  const values = sh.getDataRange().getValues();
  const head = values.shift();
  const idx = {};
  head.forEach((h, i) => idx[h] = i);
  return { sh, values, idx, width: head.length };
}

// ---------- write path ----------

// ---------- rate limiting ----------
// Apps Script can't see the visitor's IP address. If you put the Cloudflare Worker in
// cloudflare-worker.js in front of this script, it passes the real IP plus a shared key,
// and limits apply per IP. Without it, limits apply per email, per device and globally.
const LIMITS = {
  ip:     { max: 8,   secs: 600 },  // signups from one IP in 10 minutes
  ipClick:{ max: 60,  secs: 600 },  // pricing clicks from one IP in 10 minutes
  email:  { max: 6,   secs: 600 },  // posts for one email in 10 minutes
  device: { max: 8,   secs: 600 },  // signups from one browser in 10 minutes
  global: { max: 400, secs: 60 },   // everything, per minute (flood guard)
  adminFail: { max: 10, secs: 600 } // wrong admin tokens in 10 minutes
};

/** Returns true if this key is over its limit; counts the hit otherwise. */
function limited_(kind, id) {
  if (!id) return false;
  const rule = LIMITS[kind];
  const cache = CacheService.getScriptCache();
  const key = 'rl:' + kind + ':' + String(id).slice(0, 200);
  const n = Number(cache.get(key) || 0);
  if (n >= rule.max) return true;
  cache.put(key, String(n + 1), rule.secs);
  return false;
}

/** Read-only check: has this key already hit its limit? Doesn't count a hit. */
function overLimit_(kind, id) {
  const n = Number(CacheService.getScriptCache().get('rl:' + kind + ':' + String(id).slice(0, 200)) || 0);
  return n >= LIMITS[kind].max;
}

// If WORKER_KEY is set in Script properties, only requests that came through the Worker are accepted.
function trustedIp_(p) {
  const key = PropertiesService.getScriptProperties().getProperty('WORKER_KEY');
  if (!key) return { ok: true, ip: '' };
  return p.wk === key ? { ok: true, ip: String(p.ip || '') } : { ok: false };
}

// ---------- write path ----------

function doPost(e) {
  const p = (e && e.parameter) || {};
  const gate = trustedIp_(p);
  if (!gate.ok) return json_({ ok: false, error: 'forbidden' });
  if (limited_('global', 'all')) return json_({ ok: false, error: 'busy' });

  if (p.stage === 'click') {
    if (PLANS.indexOf(p.plan) === -1 || limited_('ipClick', gate.ip)) return json_({ ok: true });
    appendByHeader_(tab_('Clicks', CLICK_COLUMNS), c => c === 'received' ? new Date() : clean_(p[c]));
    return json_({ ok: true });
  }
  if (!validEmail_(p.email)) return json_({ ok: false, error: 'bad email' });
  // Honeypot field: real people never fill it in.
  if (p.website) return json_({ ok: true, code: '' });
  const email = String(p.email).trim().toLowerCase();
  if (limited_('email', email) || limited_('device', p.code) || (p.stage === 'email' && limited_('ip', gate.ip))) {
    return json_({ ok: false, error: 'rate' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    appendByHeader_(tab_('Events', EVENT_COLUMNS), c => c === 'received' ? new Date() : clean_(p[c]));
    return json_(Object.assign({ ok: true }, upsertUser_(p)));
  } finally {
    lock.releaseLock();
  }
}

function upsertUser_(p) {
  const { sh, values, idx, width } = readUsers_();
  const email = String(p.email).trim().toLowerCase();
  const now = new Date();
  let r = values.findIndex(row => String(row[idx.email]).toLowerCase() === email);
  const isNew = r === -1;
  const row = isNew ? new Array(width).fill('') : values[r];

  const set = (k, v) => { if (v != null && v !== '') row[idx[k]] = clean_(v); };
  set('email', email);
  set('name', p.name);
  // A user can upgrade their plan but a later free signup never downgrades a paid intent.
  if (PLANS.indexOf(p.plan) !== -1 && (isNew || row[idx.plan] === 'free' || p.plan !== 'free')) set('plan', p.plan);
  if (isNew) {
    set('code', /^[a-z0-9]{4,12}$/.test(p.code || '') ? p.code : Math.random().toString(36).slice(2, 8));
    ['ref', 'utm_source', 'utm_medium', 'utm_campaign', 'referrer'].forEach(k => set(k, p[k]));
    row[idx.referrals] = 0;
    row[idx.created] = now;
  }
  ['struggle', 'want', 'adhd', 'use', 'stake'].forEach(k => set(k, p[k]));
  // Pilot opt-in: only a clear "yes" is saved as yes. Anything else is left alone.
  if (String(p.pilot || '').toLowerCase() === 'yes') row[idx.pilot] = 'yes';
  if (p.stage === 'complete') row[idx.survey_done] = true;
  row[idx.updated] = now;

  if (isNew) {
    sh.appendRow(row);
    // Credit the referrer once, the first time this email joins.
    const ref = String(p.ref || '');
    if (ref && ref !== row[idx.code]) {
      const rr = values.findIndex(x => String(x[idx.code]) === ref);
      if (rr !== -1) sh.getRange(rr + 2, idx.referrals + 1).setValue((Number(values[rr][idx.referrals]) || 0) + 1);
    }
  } else {
    sh.getRange(r + 2, 1, 1, row.length).setValues([row]);
  }
  // existing = this email had already joined before this browser's signup.
  return { code: String(row[idx.code]), existing: !isNew && String(row[idx.code]) !== String(p.code || '') };
}

// ---------- read path ----------

function doGet(e) {
  const p = (e && e.parameter) || {};
  // Admin export has its own secret, so it works with or without the Cloudflare Worker in front.
  if (p.action === 'pilot') return pilotCsv_(String(p.token || ''));
  if (p.action && !trustedIp_(p).ok) return json_({ ok: false, error: 'forbidden' });
  if (p.action === 'status') return json_(status_(String(p.code || '')));
  if (p.action === 'leaderboard') return json_(leaderboard_());
  if (p.action === 'counts') return json_(counts_());
  if (p.action === 'count') return json_({ ok: true, total: Math.max(0, tab_('Users', USER_COLUMNS).getLastRow() - 1) });
  return ContentService.createTextOutput('Bodi waitlist is live');
}

// Leaderboard order: most referrals first, then whoever joined earlier.
function ranked_() {
  const { values, idx } = readUsers_();
  const order = values.map((row, i) => ({ row, i, refs: Number(row[idx.referrals]) || 0 }))
    .sort((a, b) => b.refs - a.refs || a.i - b.i);
  return { order, idx };
}

// "Sam" → "Sam", empty name → "Someone". Never exposes emails.
const display_ = (row, idx) => {
  const n = String(row[idx.name] || '').trim().split(/\s+/)[0];
  return n ? n.slice(0, 16) : 'Someone';
};

function leaderboard_() {
  const { order, idx } = ranked_();
  return {
    ok: true,
    total: order.length,
    top: order.slice(0, 10).map((x, k) => ({ rank: k + 1, name: display_(x.row, idx), referrals: x.refs }))
  };
}

/** Looks a user up by invite code. Never returns emails. */
function status_(code) {
  if (!/^[a-z0-9]{4,12}$/.test(code)) return { ok: false, error: 'bad code' };
  const { order, idx } = ranked_();
  const k = order.findIndex(x => String(x.row[idx.code]) === code);
  if (k === -1) return { ok: false, error: 'not found' };
  const me = order[k];
  // How many more invites to pass the person directly above.
  const toNext = k === 0 ? 0 : order[k - 1].refs - me.refs + 1;
  return { ok: true, position: k + 1, total: order.length, referrals: me.refs, plan: me.row[idx.plan] || 'free', name: display_(me.row, idx), toNext };
}

/**
 * How many people picked each limited plan, for the "X of 500 left" labels. Nobody has paid yet, so this
 * counts claims (plan chosen at signup). Cached for a minute so a busy page doesn't re-read the sheet.
 */
function counts_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('counts');
  if (hit) return JSON.parse(hit);
  const { values, idx } = readUsers_();
  let founding = 0, lifetime = 0;
  values.forEach(row => {
    const plan = String(row[idx.plan] || '');
    if (plan === 'founding') founding++;
    else if (plan === 'lifetime') lifetime++;
  });
  const out = { ok: true, founding: founding, lifetime: lifetime, foundingCap: CAPS.founding, lifetimeCap: CAPS.lifetime };
  cache.put('counts', JSON.stringify(out), 60);
  return out;
}

/**
 * Admin only: everyone who said yes to "Want to test Bodi with a real person first?", as CSV.
 * Open  https://script.google.com/macros/s/XXXX/exec?action=pilot&token=YOUR_ADMIN_TOKEN
 * Needs the ADMIN_TOKEN Script property. Without it this action always says forbidden.
 */
function pilotCsv_(token) {
  const secret = PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN');
  if (!secret || overLimit_('adminFail', 'all')) return json_({ ok: false, error: 'forbidden' });
  if (token !== secret) { limited_('adminFail', 'all'); return json_({ ok: false, error: 'forbidden' }); } // counts wrong guesses
  const { values, idx } = readUsers_();
  const cols = ['email', 'name', 'plan', 'adhd', 'use', 'created', 'ref', 'utm_source', 'utm_campaign'];
  const cell = v => {
    const x = v instanceof Date ? v.toISOString() : String(v == null ? '' : v);
    return '"' + x.replace(/"/g, '""') + '"';
  };
  const rows = values.filter(r => String(r[idx.pilot] || '').toLowerCase() === 'yes')
    .map(r => cols.map(c => cell(r[idx[c]])).join(','));
  return ContentService.createTextOutput([cols.join(',')].concat(rows).join('\n') + '\n').setMimeType(ContentService.MimeType.CSV);
}
