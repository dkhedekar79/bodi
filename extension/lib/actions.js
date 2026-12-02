// The action layer. The model (or the user's click) picks a tool and arguments; this file checks them against the
// tool's schema and runs a real API call: chrome.tabs, tabGroups, declarativeNetRequest, or Google's Drive and Docs.
// Nothing here clicks on a page or reads one. To add a service later (Calendar, Canvas, Notion, Todoist), add a tool
// to tools.js (worker and extension copies) and an executor below.
import { TOOLS } from './tools.js';
export { TOOLS };

// ---- validation: the subset of JSON Schema our tools use ----
export function validate(name, args) {
  const t = TOOLS[name];
  if (!t) return { ok: false, error: 'unknown_tool' };
  const err = check(t.input_schema, args, '');
  return err ? { ok: false, error: err } : { ok: true, args };
}

function check(s, v, at) {
  if (s.type === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return `${at || 'args'} must be an object`;
    for (const k of s.required || []) if (!(k in v)) return `${at}${k} is required`;
    for (const k of Object.keys(v)) {
      if (!s.properties[k]) { if (s.additionalProperties === false) return `${at}${k} is not allowed`; continue; }
      const e = check(s.properties[k], v[k], `${at}${k}.`);
      if (e) return e;
    }
    return null;
  }
  if (s.type === 'array') {
    if (!Array.isArray(v)) return `${at} must be a list`;
    if (s.maxItems != null && v.length > s.maxItems) return `${at} has too many items`;
    if (s.minItems != null && v.length < s.minItems) return `${at} needs at least ${s.minItems}`;
    for (let i = 0; i < v.length; i++) { const e = check(s.items, v[i], `${at}[${i}].`); if (e) return e; }
    return null;
  }
  if (s.type === 'string') {
    if (typeof v !== 'string') return `${at} must be text`;
    if (s.maxLength != null && v.length > s.maxLength) return `${at} is too long`;
    if (s.enum && !s.enum.includes(v)) return `${at} must be one of ${s.enum.join(', ')}`;
    return null;
  }
  if (s.type === 'integer') {
    if (!Number.isInteger(v)) return `${at} must be a whole number`;
    if (s.minimum != null && v < s.minimum) return `${at} is too small`;
    if (s.maximum != null && v > s.maximum) return `${at} is too big`;
    if (s.enum && !s.enum.includes(v)) return `${at} must be one of ${s.enum.join(', ')}`;
    return null;
  }
  return null;
}

// Extra checks the schema can't express: only real web links open, only plain domains get blocked.
export function sanitize(name, args) {
  if (name === 'open_tabs') {
    const urls = args.urls.filter((u) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } });
    if (!urls.length) return { ok: false, error: 'no_valid_urls' };
    return { ok: true, args: { ...args, urls } };
  }
  if (name === 'block_sites') {
    const sites = args.sites.map((s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter((s) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s));
    if (!sites.length) return { ok: false, error: 'no_valid_sites' };
    return { ok: true, args: { ...args, sites } };
  }
  return { ok: true, args };
}

// ---- asking first ----
// Each kind of action is asked about the first time. "Just do it from now on" remembers it, per kind.
export const KINDS = {
  open_tabs: 'open', group_tabs: 'group', close_tabs_except: 'close_tabs', block_sites: 'block',
  create_doc: 'create_doc', format_doc: 'create_doc', insert_outline: 'create_doc', create_file: 'create_doc', start_block: 'start',
};
export const ASK = {
  open: 'Want me to open those tabs?',
  group: 'Want me to put those tabs in a group?',
  close_tabs: 'Want me to close the rest?',
  block: 'Want me to block those sites?',
  create_doc: 'Want me to make a Google Doc for this? It goes in your Drive. I only touch files I make.',
  start: 'Want me to start a block?',
};
export async function consented(kind) {
  const { consent } = await chrome.storage.local.get('consent');
  return !!(consent && consent[kind] === 'always');
}
export async function remember(kinds) {
  const { consent } = await chrome.storage.local.get('consent');
  const next = { ...(consent || {}) };
  for (const k of kinds) next[k] = 'always';
  await chrome.storage.local.set({ consent: next });
}
