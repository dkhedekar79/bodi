// Links from the extension to Bodi's website. The dashboard, Focus, Progress and Settings live there; the extension only keeps what needs Chrome.
import { webUrl } from './api.js';
import { OLD_WEB_URLS, WEB_URL } from './config.js';

const PAGE = { today: '/dashboard', home: '/dashboard', focus: '/lockin', recap: '/progress', insights: '/progress', settings: '/account', rules: '/account', memory: '/account', setup: '/dashboard', welcome: '/onboarding', connect: '/onboarding?step=chrome' };

/** The address of a page on the site. `task`, `minutes` and `stopwatch` fill in the box on Home. */
export async function siteLink(page = 'home', { task = '', minutes, stopwatch } = {}) {
  const q = task ? `?${new URLSearchParams({ task, ...(minutes && { minutes: String(minutes) }), ...(stopwatch && { stopwatch: '1' }) })}` : '';
  return `${await webUrl()}${PAGE[page] || PAGE.home}${q}`;
}
export async function openSite(page, fill) { return chrome.tabs.create({ url: await siteLink(page, fill) }); }

/** Is this one of Bodi's own addresses, new or old? */
export async function isBodiSite(origin) { return !!origin && [await webUrl(), WEB_URL, ...OLD_WEB_URLS].includes(origin); }
