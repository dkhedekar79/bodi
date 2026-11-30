/**
 * Optional: put this Cloudflare Worker in front of the Apps Script to rate-limit by IP address.
 * Apps Script never sees the visitor's IP, so per-IP limits need a proxy like this one.
 *
 * Setup (free plan is enough):
 *   1. Cloudflare dashboard → Workers & Pages → Create → Worker. Paste this file. Deploy.
 *   2. Worker → Settings → Variables and secrets, add:
 *        APPS_SCRIPT_URL  = https://script.google.com/macros/s/.../exec
 *        WORKER_KEY       = any long random string (type: Secret)
 *   3. In Apps Script → Project Settings → Script properties, add WORKER_KEY with the same value.
 *      From then on the script only accepts requests that came through this Worker.
 *   4. Put the Worker URL (https://bodi-waitlist.<you>.workers.dev) in CONFIG.ENDPOINT and rebuild.
 *
 * The Worker adds the caller's IP and the key to every request; apps-script.gs applies the limits.
 * It also drops obvious floods itself, per IP, per Worker instance.
 */
const hits = new Map(); // ip -> [count, windowStart]
const BURST = 30, WINDOW_MS = 60_000;

function burst(ip) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h[1] > WINDOW_MS) { hits.set(ip, [1, now]); return false; }
  h[0]++;
  if (hits.size > 5000) hits.clear();
  return h[0] > BURST;
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const ip = req.headers.get('CF-Connecting-IP') || '';
    if (burst(ip)) {
      return new Response(JSON.stringify({ ok: false, error: 'rate' }), { status: 429, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const url = new URL(env.APPS_SCRIPT_URL);
    let init = { method: req.method, redirect: 'follow' };
    if (req.method === 'POST') {
      const form = new URLSearchParams(await req.text());
      form.set('ip', ip);
      form.set('wk', env.WORKER_KEY);
      init.body = form;
      init.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    } else {
      new URL(req.url).searchParams.forEach((v, k) => url.searchParams.set(k, v));
      url.searchParams.set('ip', ip);
      url.searchParams.set('wk', env.WORKER_KEY);
    }
    const res = await fetch(url, init);
    return new Response(await res.text(), { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
};
