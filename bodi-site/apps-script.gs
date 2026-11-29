/**
 * Bodi waitlist → Google Sheet
 *
 * Paste this into Extensions → Apps Script on a new Google Sheet,
 * then Deploy → New deployment → Web app
 *   Execute as: Me
 *   Who has access: Anyone
 * Copy the web app URL into CONFIG.ENDPOINT in index.html.
 *
 * Each signup sends two rows:
 *   stage = "email"     → sent when someone enters their email (step 1)
 *   stage = "complete"  → sent when they finish the survey
 * Comparing the two counts shows where people drop off.
 */

const COLUMNS = [
  'received', 'stage', 'plan', 'email', 'name',
  'struggle', 'want', 'adhd', 'use', 'stake',
  'code', 'ref', 'utm_source', 'utm_medium', 'utm_campaign', 'referrer', 'at'
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(COLUMNS);
      sheet.setFrozenRows(1);
    }
    const p = (e && e.parameter) || {};
    // Basic sanity limits so junk posts can't flood the sheet with huge cells.
    const clean = v => String(v == null ? '' : v).slice(0, 500);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email || '')) {
      return ContentService.createTextOutput('bad email');
    }
    const row = COLUMNS.map(c => c === 'received' ? new Date() : clean(p[c]));
    // Stop formulas being injected into the sheet.
    const safe = row.map(v => typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v);
    sheet.appendRow(safe);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

/** Quick health check: open the web app URL in a browser and you should see "Bodi waitlist is live". */
function doGet() {
  return ContentService.createTextOutput('Bodi waitlist is live');
}
