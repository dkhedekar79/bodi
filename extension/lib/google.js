// Google Drive and Docs over plain HTTPS, with a token from chrome.identity.
// One scope: drive.file. Bodi can only see and change files Bodi created. That keeps the extension out of
// Google's restricted-scope review. (documents.batchUpdate accepts drive.file for files the app created.)
const store = chrome.storage.local;

async function endpoints() {
  const { dev } = await store.get('dev');
  return {
    drive: (dev && dev.googleDrive) || 'https://www.googleapis.com/drive/v3',
    docs: (dev && dev.googleDocs) || 'https://docs.googleapis.com/v1',
    fakeToken: dev && dev.fakeToken,
  };
}

export class GoogleError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

function identityToken(interactive) {
  return new Promise((resolve, reject) => {
    try {
      chrome.identity.getAuthToken({ interactive }, (res) => {
        const t = res && (res.token || res);
        if (chrome.runtime.lastError || !t) reject(new GoogleError('google_auth', chrome.runtime.lastError && chrome.runtime.lastError.message));
        else resolve(typeof t === 'string' ? t : t.token);
      });
    } catch (e) { reject(new GoogleError('google_auth', e.message)); }
  });
}

export async function getToken(interactive = true) {
  const ep = await endpoints();
  if (ep.fakeToken) return ep.fakeToken; // tests only
  return identityToken(interactive);
}

export async function isConnected() {
  try { await getToken(false); return true; } catch { return false; }
}

async function call(method, url, body, retry = true) {
  const token = await getToken(true);
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && retry) {
    try { await new Promise((r) => chrome.identity.removeCachedAuthToken({ token }, r)); } catch { /* no identity in tests */ }
    return call(method, url, body, false);
  }
  if (!res.ok) throw new GoogleError(res.status === 403 ? 'google_forbidden' : res.status === 429 ? 'google_busy' : 'google_http', `Google said ${res.status}`);
  return res.json();
}

export async function createDoc(title) {
  const ep = await endpoints();
  const f = await call('POST', `${ep.drive}/files`, { name: title, mimeType: 'application/vnd.google-apps.document' });
  return f.id;
}
const MIME = { doc: 'application/vnd.google-apps.document', sheet: 'application/vnd.google-apps.spreadsheet', slides: 'application/vnd.google-apps.presentation' };
const VIEW = { doc: 'document', sheet: 'spreadsheets', slides: 'presentation' };
export async function createFile(kind, title) {
  const ep = await endpoints();
  const f = await call('POST', `${ep.drive}/files`, { name: title, mimeType: MIME[kind] });
  return f.id;
}
export async function fileUrlFor(kind, id) {
  const { dev } = await store.get('dev');
  if (dev && dev.docViewBase) return `${dev.docViewBase}${id}/edit`; // tests
  return `https://docs.google.com/${VIEW[kind]}/d/${id}/edit`;
}
export async function trashDoc(id) {
  const ep = await endpoints();
  return call('PATCH', `${ep.drive}/files/${encodeURIComponent(id)}`, { trashed: true });
}
export async function batchUpdate(id, requests) {
  const ep = await endpoints();
  return call('POST', `${ep.docs}/documents/${encodeURIComponent(id)}:batchUpdate`, { requests });
}
export async function getDoc(id) {
  const ep = await endpoints();
  return call('GET', `${ep.docs}/documents/${encodeURIComponent(id)}`);
}
export const docUrl = (id, headingId, base = 'https://docs.google.com/document/d/') => `${base}${id}/edit${headingId ? '#heading=' + headingId : ''}`;
export async function docUrlFor(id, headingId) {
  const { dev } = await store.get('dev');
  return docUrl(id, headingId, (dev && dev.docViewBase) || undefined); // dev.docViewBase lets tests open a local page
}
