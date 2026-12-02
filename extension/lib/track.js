// Anonymous usage events, sent to PostHog. Event names and properties are allowlisted in lib/core.js,
// so a URL, page text or anything personal cannot be sent by accident. The user can switch it off in Settings.
import { POSTHOG_KEY, POSTHOG_HOST } from './config.js';
import { cleanTrack } from './core.js';

const store = chrome.storage.local;
const VERSION = chrome.runtime.getManifest().version;

async function anonId() {
  const { installId: id } = await store.get('installId');
  if (id) return id;
  const fresh = crypto.randomUUID();
  await store.set({ installId: fresh });
  return fresh;
}

export async function track(event, props) {
  try {
    const clean = cleanTrack(event, props);
    if (!clean) return;
    const { settings, dev } = await store.get(['settings', 'dev']);
    if (settings && settings.shareUsage === false) return;
    const host = (dev && dev.trackUrl) || POSTHOG_HOST;
    const key = (dev && dev.trackKey) || POSTHOG_KEY;
    if (!key) return;
    await fetch(host.replace(/\/+$/, '') + '/i/v0/e/', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      keepalive: true,
      body: JSON.stringify({
        api_key: key, event, distinct_id: await anonId(), timestamp: new Date().toISOString(),
        properties: { ...clean, $lib: 'bodi-extension', ext_version: VERSION, $geoip_disable: true },
      }),
    });
  } catch (e) { /* tracking must never break Bodi */ }
}
