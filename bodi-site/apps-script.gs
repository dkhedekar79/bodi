/**
 * Bodi early backend: waitlist, users and lifetime pre-orders, on a Google Sheet.
 *
 * Setup (full steps in README.md):
 *   1. Paste this into Extensions → Apps Script on a new Google Sheet.
 *   2. Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
 *   3. Copy the web app URL into CONFIG.ENDPOINT in src/build.py's site config.
 *   4. For pre-orders: Project Settings → Script properties, add
 *        STRIPE_SECRET_KEY   = rk_live_... (restricted key, read access to Checkout Sessions)
 *        STRIPE_PAYMENT_LINK = plink_...   (the id of your £69.99 payment link)
 *      then run installTriggers() once from the editor.
 *
 * Tabs it creates and keeps up to date:
 *   Events     raw log of every post from the page (one row per step, for funnel drop-off)
 *   Users      one row per email: plan, survey answers, invite code, referrals, pre-order status
 *   Preorders  one row per paid Stripe checkout
 *
 * Endpoints:
 *   POST (form-encoded)     stage=email|complete, email, plan, ...  → upserts the user
 *   GET  ?action=status&code=abc123                                → {position,total,referrals,plan,preorder}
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
  'survey_done', 'preorder', 'preorder_paid_at', 'preorder_amount', 'preorder_currency',
  'created', 'updated'
];

const PREORDER_COLUMNS = ['paid_at', 'email', 'code', 'amount', 'currency', 'stripe_session', 'payment_intent'];

// Each referral moves you up this many places.
const REFERRAL_BOOST = 10;
const PLANS = ['free', 'lifetime', 'pro'];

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
  if (p.plan === 'lifetime' && !row[idx.preorder]) row[idx.preorder] = 'started';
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
  if (p.action === 'count') return json_({ ok: true, total: Math.max(0, tab_('Users', USER_COLUMNS).getLastRow() - 1) });
  return ContentService.createTextOutput('Bodi waitlist is live');
}

/** Looks a user up by invite code. Never returns emails or names. */
function status_(code) {
  if (!/^[a-z0-9]{4,12}$/.test(code)) return { ok: false, error: 'bad code' };
  const { values, idx } = readUsers_();
  const r = values.findIndex(row => String(row[idx.code]) === code);
  if (r === -1) return { ok: false, error: 'not found' };
  // Place = join order, minus a boost per referral. Paid pre-orders go to the front.
  const score = (row, i) => row[idx.preorder] === 'paid' ? -1e9 + i : i - REFERRAL_BOOST * (Number(row[idx.referrals]) || 0);
  const mine = score(values[r], r);
  const ahead = values.reduce((n, row, i) => n + (i !== r && score(row, i) < mine ? 1 : 0), 0);
  const u = values[r];
  return {
    ok: true,
    position: ahead + 1,
    total: values.length,
    referrals: Number(u[idx.referrals]) || 0,
    plan: u[idx.plan] || 'free',
    preorder: u[idx.preorder] || ''
  };
}

// ---------- Stripe pre-orders ----------

/**
 * Pulls completed checkouts for the lifetime payment link from Stripe and marks those users as paid.
 * Runs every 10 minutes once installTriggers() has been run. Safe to run by hand any time.
 * Polling is used instead of a webhook because Apps Script can't read Stripe's signature header.
 */
function syncStripePreorders() {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('STRIPE_SECRET_KEY');
  const link = props.getProperty('STRIPE_PAYMENT_LINK');
  if (!key || !link) throw new Error('Set STRIPE_SECRET_KEY and STRIPE_PAYMENT_LINK in Script properties first.');

  const pre = tab_('Preorders', PREORDER_COLUMNS);
  const seen = new Set(pre.getLastRow() > 1 ? pre.getRange(2, 6, pre.getLastRow() - 1, 1).getValues().map(v => v[0]) : []);

  let after = '';
  const fresh = [];
  for (let page = 0; page < 20; page++) {
    const url = 'https://api.stripe.com/v1/checkout/sessions?limit=100&status=complete&payment_link=' + encodeURIComponent(link) + (after ? '&starting_after=' + after : '');
    const res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('Stripe ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
    const body = JSON.parse(res.getContentText());
    body.data.forEach(s => {
      if (s.payment_status === 'paid' && !seen.has(s.id)) fresh.push(s);
    });
    if (!body.has_more || !body.data.length) break;
    after = body.data[body.data.length - 1].id;
  }
  if (!fresh.length) return 0;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const { sh, values, idx } = readUsers_();
    fresh.forEach(s => {
      const email = String((s.customer_details && s.customer_details.email) || s.customer_email || '').toLowerCase();
      const code = String(s.client_reference_id || '');
      const paidAt = new Date(s.created * 1000);
      const amount = (s.amount_total || 0) / 100;
      const currency = String(s.currency || '').toUpperCase();
      pre.appendRow([paidAt, clean_(email), clean_(code), amount, currency, s.id, s.payment_intent || '']);

      let r = values.findIndex(row => code && String(row[idx.code]) === code);
      if (r === -1) r = values.findIndex(row => email && String(row[idx.email]).toLowerCase() === email);
      if (r === -1) {
        // Paid without going through the waitlist: add them as a user.
        const row = USER_COLUMNS.map(() => '');
        row[idx.email] = clean_(email); row[idx.code] = /^[a-z0-9]{4,12}$/.test(code) ? code : Math.random().toString(36).slice(2, 8);
        row[idx.referrals] = 0; row[idx.created] = paidAt;
        values.push(row);
        r = values.length - 1;
        sh.appendRow(row);
      }
      const row = values[r];
      row[idx.plan] = 'lifetime';
      row[idx.preorder] = 'paid';
      row[idx.preorder_paid_at] = paidAt;
      row[idx.preorder_amount] = amount;
      row[idx.preorder_currency] = currency;
      row[idx.updated] = new Date();
      sh.getRange(r + 2, 1, 1, row.length).setValues([row]);
    });
  } finally {
    lock.releaseLock();
  }
  return fresh.length;
}

/** Run once from the Apps Script editor after adding the Stripe script properties. */
function installTriggers() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'syncStripePreorders')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncStripePreorders').timeBased().everyMinutes(10).create();
}
