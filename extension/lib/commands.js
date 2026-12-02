// Chat commands that run locally. No AI call, no cost.

const SYNONYMS = {
  docs: ['docs.google.com'], doc: ['docs.google.com'], 'google docs': ['docs.google.com'], 'google doc': ['docs.google.com'],
  sheets: ['sheets.google.com'], sheet: ['sheets.google.com'], slides: ['slides.google.com'],
  drive: ['drive.google.com'], classroom: ['classroom.google.com'], canvas: ['instructure.com', 'canvas.'],
  notion: ['notion.so'], gmail: ['mail.google.com'], mail: ['mail.google.com'], email: ['mail.google.com'],
};

const clean = (s) => String(s).trim().replace(/[.!?]+$/, '').trim();

export function parseCommand(text) {
  const t = clean(text).toLowerCase().replace(/\s+/g, ' ');
  if (/^(how (much )?(time|long)( is)?( there)?( left| remaining)?|time left|how long left|time remaining|how much left)$/.test(t)) return { type: 'time' };
  if (/^(pause|pause (it|the timer|the block))$/.test(t)) return { type: 'pause' };
  if (/^(resume|unpause|continue|resume (it|the timer|the block))$/.test(t)) return { type: 'resume' };
  if (/^undo( that)?$/.test(t)) return { type: 'undo' };
  const m = t.match(/^(?:close|shut|kill) (?:everything|all|the rest|all tabs|other tabs|everything else) (?:but|except(?: for)?|apart from) (?:the |my )?(.+?)(?: tabs?)?$/);
  if (m && m[1]) return { type: 'close_but', arg: m[1] };
  return null;
}

// Does this tab match what the user named? "docs" matches docs.google.com, or "Docs" in the title.
export function tabMatches(keyword, tab) {
  const k = String(keyword).toLowerCase().trim();
  if (!k) return false;
  const url = String(tab.url || '').toLowerCase();
  const title = String(tab.title || '').toLowerCase();
  const hosts = SYNONYMS[k] || [];
  if (hosts.some((h) => url.includes(h))) return true;
  let host = '';
  try { host = new URL(url).hostname; } catch { /* about:blank etc. */ }
  return title.includes(k) || host.includes(k.replace(/\s+/g, ''));
}

// Deep chat (Sonnet) is for "check my thesis" and the like. Everything else is Haiku.
export function wantsDeep(text) {
  return /\b(thesis|argument|check my (essay|intro|paragraph|draft|conclusion)|is this (a )?(good|strong|clear))\b/i.test(text);
}
