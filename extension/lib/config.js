// Fill these in after you deploy the Worker (see worker/README.md), before you build for the Web Store.
// Leave WORKER_URL empty and the AI check stays off. Everything else works without it.
export const WORKER_URL = 'https://bodi-ai.dskhedekar7.workers.dev'; // e.g. 'https://bodi-ai.yourname.workers.dev'
export const SHARED_SECRET = 'blahblahblah67'; // the same value you set as SHARED_SECRET on the Worker

// PostHog project key, from PostHog > Project settings. Empty means nothing is ever sent.
// Use https://us.i.posthog.com instead if your project is on the US cloud.
export const POSTHOG_KEY = ''; // e.g. 'phc_xxxxxxxx'
export const POSTHOG_HOST = 'https://eu.i.posthog.com';
// Bodi's website and API (the web/ folder).
// Settings can point one browser at another address, such as http://localhost:3000.
// OLD_WEB_URLS are earlier addresses: a browser that isn't connected yet moves off them by itself (see boot in background.js).
export const OLD_WEB_URLS = ['https://bodi-gamma.vercel.app', 'https://usebodi.vercel.app'];
export const WEB_URL = 'https://www.usebodi.com';
// The Bodi site, for the "you're in" page that links a site visitor to their install.
export const SITE_URL = 'https://www.usebodi.com/';
