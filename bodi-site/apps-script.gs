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
 * Endpoints:
 *   POST (form-encoded)     stage=email|complete, email, plan, ...  → upserts the user
 *   POST (form-encoded)     stage=click, plan, page, ...             → logs a pricing click
 *   GET  ?action=status&code=abc123                                → {position,total,referrals,plan}
 *   GET  ?action=leaderboard                                       → top 10 by referrals (first names only)
 *   GET  (no params)                                               → health check text
 */

const EVENT_COLUMNS = [
  'received', 'stage', 'plan', 'email', 'name',
  'struggle', 'want', 'adhd', 'use', 'stake',
  'code', 'ref', 'utm_source', 'utm_medium', 'utm_campaign', 'referrer', 'at'
];

const USER_COLUMNS = [
  'email', 'name', 'plan', 'code', 'ref', 'referrals',
  'struggle', 'want', 'adhd', 'use', 'stake',
  'utm_source', 'utm_medium', 'utm_campaign', 'referrer',
  'survey_done',
  'created', 'updated'
];

const CLICK_COLUMNS = ['received', 'plan', 'page', 'cur', 'code', 'ref', 'utm_source', 'utm_medium', 'utm_campaign', 'referrer'];

const PLANS = ['free', 'founding', 'pro', 'lifetime'];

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
  }
  return sh;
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
  return { sh, values, idx };
}

// ---------- write path ----------

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const p = (e && e.parameter) || {};
    if (p.stage === 'click') {
      if (PLANS.indexOf(p.plan) !== -1) tab_('Clicks', CLICK_COLUMNS).appendRow(CLICK_COLUMNS.map(c => c === 'received' ? new Date() : clean_(p[c])));
      return ContentService.createTextOutput('ok');
    }
    if (!validEmail_(p.email)) return ContentService.createTextOutput('bad email');
    // Honeypot field: real people never fill it in.
    if (p.website) return ContentService.createTextOutput('ok');

    tab_('Events', EVENT_COLUMNS).appendRow(EVENT_COLUMNS.map(c => c === 'received' ? new Date() : clean_(p[c])));
    upsertUser_(p);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

function upsertUser_(p) {
  const { sh, values, idx } = readUsers_();
  const email = String(p.email).trim().toLowerCase();
  const now = new Date();
  let r = values.findIndex(row => String(row[idx.email]).toLowerCase() === email);
  const isNew = r === -1;
  const row = isNew ? USER_COLUMNS.map(() => '') : values[r];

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
}

// ---------- read path ----------

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'status') return json_(status_(String(p.code || '')));
  if (p.action === 'leaderboard') return json_(leaderboard_());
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
