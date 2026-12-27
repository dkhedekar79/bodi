// Thin client for the Bodi backend (web/). Extension tokens (be_...) come from pairing and live only in chrome.storage.local.
import { WEB_URL } from './config.js';

// The backend's address: what you typed in Settings, or the one built into config.js. '' means none, and everything local still works.
export async function webUrl() {
  const { webUrl: own } = await chrome.storage.local.get('webUrl');
  return cleanUrl(own) || cleanUrl(WEB_URL);
}

// https everywhere, plain http only for a copy running on this computer.
export function cleanUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    return u.protocol === 'https:' || (local && u.protocol === 'http:') ? u.origin : '';
  } catch { return ''; }
}

export class ApiError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}

async function call(path, { method = 'GET', token, body, timeout = 75000 } = {}) {
  const base = await webUrl();
  if (!base) throw new ApiError(0, 'no_backend', "Bodi's website isn't set yet.");
  let res;
  try {
    res = await fetch(`${base}/api${path}`, {
      method, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout),
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    });
  } catch (e) { throw new ApiError(0, 'network', "Couldn't reach Bodi's website."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || data.code || `http_${res.status}`, data.message);
  return data;
}

export const api = {
  pair: (pairingCode, wait = false) => call('/pair', { method: 'POST', body: { pairingCode, ...(wait && { wait }) } }),
  session: (token) => call('/session', { token }),
  event: (token, ev) => call('/events', { method: 'POST', token, body: ev }),
  commands: (token, plan = false) => call(plan ? '/commands?plan=1' : '/commands', { token }),
  ack: (token, id, status, error) => call('/commands/ack', { method: 'POST', token, body: { id, status, error } }),
  agentStep: (token, body) => call('/agent', { method: 'POST', token, body }),
  agentReply: (token, body) => call('/agent/reply', { method: 'POST', token, body }),
  kinds: (token, items) => call('/planner/kinds', { method: 'POST', token, body: { items } }),
  unlock: (token, body) => call('/unlock', { method: 'POST', token, body, timeout: 25000 }),
  usage: (token, dayStart) => call(`/usage?dayStart=${dayStart}`, { token }),
  disconnect: (token) => call('/disconnect', { method: 'POST', token, body: {} }),
};
