// The link to Bodi's backend: pairing, the event queue, the command queue, the browser agent and the yes/no before closing tabs.
// The block and its timer live in background.js. This file only reports them, and asks background.js (through `host`) to change them.
import { api, ApiError, webUrl, cleanUrl } from './api.js';
import { isBodiSite } from './site.js';
import { runAgent } from './agent.js';
import { planFromSite, savePlan } from './plan.js';
import { makeTools, fireReminder } from './browser-tools.js';

const store = chrome.storage.local;
const get = async (k) => (await store.get(k))[k];
const APPROVAL_SECONDS = 45;
const CHAT_WINDOW_MS = 180000; // poll quickly for this long after the site asks
const EVENT_MAX_AGE_MS = 23 * 3600000; // the server refuses events older than a day

const LIMITS = ['nudge', 'redirect', 'lock'], NUDGES = ['off', 'gentle', 'normal', 'pushy'];
// What you said you mostly work on, as a note Bodi keeps.
const WORK_NOTE = {
  school: "I'm a student. Most of my work is essays, problem sets and revision.", job: 'I work a desk job: docs, email and deep work.',
  own: "I'm building my own company or product, so nobody sets my deadlines but me.", mix: 'My work is a mix of study, a job and my own projects.',
};

const retryable = (e) => e.status === 0 || e.status >= 500 || e.status === 429;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * host: { notify(title, message), focusStatus(), startFocus(task, minutes, stopwatch), startBreak(minutes), stopFocus(),
 *         planner, closeTabs(tabs), addSteps(items), lists(), setLists({ block, allow }), settings(), setSettings(patch), setWork(note), badge() }
 */
export function createCloud(host) {
  const pairing = () => get('pairing').then((p) => p || null);

  // ---------- pairing ----------
  async function pair(code) { return connected(await api.pair(clip(code, 64))); }
  async function connected(r) {
    await chrome.storage.session.remove('pairCode');
    await store.set({ pairing: { token: r.token, sessionId: r.sessionId, site: await webUrl(), pairedAt: Date.now() } });
    await store.remove(['eventQueue', 'commandReceipts']);
    planAt = 0;
    await heartbeat();
    const f = await host.focusStatus();
    if (f.session) await event('session_started', { task: f.session.task, duration: Math.min(90, Math.max(1, f.session.minutesLeft)), ...(f.session.stopwatch && { stopwatch: true, elapsed: f.session.elapsed }) });
    watch();
    return true;
  }
  // The other way round, for when the site can't see the extension: Bodi shows a code, you paste it on the site, and this browser
  // asks until the site has claimed it. The code is 128 random bits, lives ten minutes here and is only ever sent to Bodi's server.
  const CODE_MS = 10 * 60000;
  const pending = async () => { const { pairCode } = await chrome.storage.session.get('pairCode'); return pairCode && pairCode.until > Date.now() ? pairCode : null; };
  async function newCode() {
    let c = await pending();
    if (!c || c.until - Date.now() < CODE_MS / 2) {
      const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
      const code = [...crypto.getRandomValues(new Uint8Array(26))].map((b) => B32[b & 31]).join('').match(/.{1,5}/g).join('-');
      c = { code, until: Date.now() + CODE_MS };
      await chrome.storage.session.set({ pairCode: c });
    }
    waitForSite();
    return c;
  }
  let waiting = false;
  async function waitForSite() {
    if (waiting) return;
    waiting = true;
    try {
      for (let c; (c = await pending()); await new Promise((r) => setTimeout(r, 2500))) {
        const r = await api.pair(c.code, true).catch(() => null);
        if (r && r.token) { await connected(r); host.notify('Bodi', 'This browser is connected.'); return; }
      }
    } finally { waiting = false; }
  }
  async function unpair({ remote = true } = {}) {
    const p = await pairing();
    if (p && remote) await api.disconnect(p.token).catch(() => {});
    await store.remove(['pairing', 'eventQueue', 'commandReceipts', 'plan', 'planNote']); // the plan belongs to the account
    return true;
  }
  // The site can revoke this browser at any time. A 401 means it did.
  async function dropIfRevoked(e, token) {
    if (!(e instanceof ApiError) || e.status !== 401 || (await pairing())?.token !== token) return;
    await unpair({ remote: false });
  }

  // ---------- events: sent in order, kept while offline ----------
  let sending = Promise.resolve();
  function event(type, data = {}) {
    const ev = { eventId: crypto.randomUUID(), type, data, occurredAt: new Date().toISOString() };
    const run = sending.then(async () => {
      if (!(await pairing())) return false;
      await store.set({ eventQueue: [...((await get('eventQueue')) || []), ev].slice(-60) });
      return flush();
    });
    sending = run.catch(() => {});
    return run;
  }
  async function flush() {
    const p = await pairing();
    let queue = (await get('eventQueue')) || [];
    if (!p) return false;
    while (queue.length) {
      if (Date.now() - Date.parse(queue[0].occurredAt) < EVENT_MAX_AGE_MS) {
        try { await api.event(p.token, queue[0]); }
        catch (e) {
          await dropIfRevoked(e, p.token);
          if (retryable(e) || e.status === 401) return false;
        }
      }
      queue = queue.slice(1);
      await store.set({ eventQueue: queue });
    }
    return true;
  }
  async function heartbeat() {
    const p = await pairing();
    if (!p) return;
    try { await api.event(p.token, { eventId: crypto.randomUUID(), type: 'heartbeat', data: {}, occurredAt: new Date().toISOString() }); }
    catch (e) { await dropIfRevoked(e, p.token); }
  }
  /** Every 30 seconds, from the alarm. */
  async function tick() {
    if (await pending()) waitForSite(); // Chrome may have stopped the worker in between
    if (!(await pairing())) return;
    await heartbeat();
    const run = sending.then(flush);
    sending = run.catch(() => {});
    await run;
    await poll();
  }

  // ---------- commands queued on the website ----------
  let watchUntil = 0, watchTimer = null, polling = null;
  function watch() {
    watchUntil = Date.now() + CHAT_WINDOW_MS;
    if (!watchTimer) next(2500);
  }
  function next(delay) {
    watchTimer = setTimeout(async () => {
      watchTimer = null;
      if (Date.now() >= watchUntil || !(await pairing())) return;
      next((await poll().catch(() => false)) ? 2500 : 10000);
    }, delay);
  }
  function poll() {
    if (!polling) polling = drain().finally(() => { polling = null; });
    return polling;
  }
  // Now and then the site also says which plan this account is on. `note` is its proof for the AI Worker.
  const PLAN_EVERY_MS = 10 * 60000;
  let planAt = 0;
  async function drain() {
    const p = await pairing();
    if (!p) return false;
    let commands;
    const askPlan = Date.now() - planAt > PLAN_EVERY_MS;
    try {
      const r = await api.commands(p.token, askPlan);
      commands = r.commands || [];
      const plan = askPlan && planFromSite(r.plan);
      if (plan && (await pairing())?.token === p.token) { await savePlan(plan); await store.set({ planNote: r.planNote || '' }); planAt = Date.now(); }
    }
    catch (e) { await dropIfRevoked(e, p.token); return false; }
    // Remember finished work until the server confirms it, so a restart never runs a command twice.
    const receipts = (await get('commandReceipts')) || {};
    for (const c of commands) {
      if ((await pairing())?.token !== p.token) return false;
      if ((c.status && c.status !== 'pending') || Date.parse(c.expiresAt) <= Date.now()) continue;
      if (!receipts[c.id]) {
        try { receipts[c.id] = { status: 'executed', report: await runCommand(c) }; }
        catch (e) { receipts[c.id] = { status: 'failed', error: clip(e?.message || e, 200) }; }
        await store.set({ commandReceipts: receipts });
      }
      const r = receipts[c.id];
      try {
        if (r.report) { await api.agentReply(p.token, r.report); delete r.report; await store.set({ commandReceipts: receipts }); }
        await api.ack(p.token, c.id, r.status, r.error);
      } catch { return false; } // only the report is retried, never the browser action
      delete receipts[c.id];
      await store.set({ commandReceipts: receipts });
    }
    return true;
  }
  async function runCommand(c) {
    const d = c.payload || {};
    if (c.type === 'setup_workspace') { await host.startFocus(d.task, d.duration); if (d.outline?.length) await host.addSteps(d.outline); }
    else if (c.type === 'start_focus') await host.startFocus(d.task, d.duration, d.stopwatch === true);
    else if (c.type === 'start_break') { if (!(await host.startBreak(d.duration ?? 5))) throw new Error('No block is running.'); }
    else if (c.type === 'stop_focus') await host.stopFocus();
    else if (c.type === 'agent_task') {
      const r = await ask(d.text, { source: c.source || 'web', commandId: c.id });
      host.notify('Bodi', r.reply.slice(0, 180));
      return { reply: r.reply, goal: r.goal, steps: r.steps.length, engine: r.engine, commandId: c.id };
    } else throw new Error('unsupported command');
  }

  // ---------- the agent: the server picks the next actions, this browser runs them ----------
  let agentChain = Promise.resolve();
  function ask(text, { source, commandId = null, conversation = [] }) {
    const run = agentChain.then(async () => {
      const p = await pairing();
      if (!p) throw new Error('not paired');
      const goal = clip(text, 1000);
      if (!goal) throw new Error('empty request');
      try {
        const r = await runAgent(goal, { token: p.token, tools: makeTools({ ...host, confirm }), source, commandId, conversation, step: api.agentStep });
        if (!commandId) await api.agentReply(p.token, { reply: r.reply, goal, steps: r.steps.length, engine: r.engine }).catch(() => {});
        return { ...r, goal };
      } catch (e) { await dropIfRevoked(e, p.token); throw e; }
    });
    agentChain = run.catch(() => {});
    return run;
  }

  /** Titles only: is each one work, a meeting, a break or an activity? null when this browser isn't connected. */
  async function askKinds(items) {
    const p = await pairing();
    return p ? (await api.kinds(p.token, items)).kinds : null;
  }

  /** Asking to open a site for a while, and whether a page is what was asked for. null when this browser isn't connected. */
  async function unlock(body) {
    const p = await pairing();
    return p ? api.unlock(p.token, body) : null;
  }

  // ---------- yes or no before tabs close ----------
  // The question shows on every open page and as a notification. The first answer wins. Silence is "unanswered", never "no".
  let approval = null;
  // Only Bodi's own site and extension pages see tab titles. Other pages see just the site names.
  const view = (full) => approval && { id: approval.id, text: full ? approval.text : approval.publicText, expiresAt: approval.expiresAt };
  async function broadcast() {
    for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] }).catch(() => [])) {
      chrome.tabs.sendMessage(t.id, { type: 'cloud:approval', approval: view(await isBodiSite(cleanUrl(t.url))) }, { frameId: 0 }).catch(() => {});
    }
  }
  function answer(id, yes) {
    if (!approval || approval.id !== id) return false;
    approval.finish(yes ? 'yes' : 'no');
    return true;
  }
  function confirm(text, { publicText = text } = {}) {
    approval?.finish('unanswered');
    const id = 'bodi-approval-' + crypto.randomUUID();
    return new Promise((resolve) => {
      const finish = (result) => {
        if (approval?.id !== id) return;
        approval = null;
        clearTimeout(timer); clearInterval(keepAlive);
        chrome.notifications.clear(id).catch(() => {});
        host.badge();
        broadcast();
        resolve(result);
      };
      const timer = setTimeout(() => finish('unanswered'), APPROVAL_SECONDS * 1000);
      // Waiting makes no extension calls, and Chrome stops an idle worker after 30 seconds.
      const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20000);
      approval = { id, text, publicText, expiresAt: Date.now() + APPROVAL_SECONDS * 1000, finish };
      chrome.action.setBadgeBackgroundColor({ color: '#F5B301' });
      chrome.action.setBadgeText({ text: '?' });
      broadcast();
      chrome.notifications.create(id, {
        type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title: 'Bodi: close tabs?', message: text.slice(0, 300),
        buttons: [{ title: 'Keep open' }, { title: 'Close tabs' }], requireInteraction: true,
      }).catch(() => {});
    });
  }
  chrome.notifications.onButtonClicked.addListener((id, i) => answer(id, i === 1));

  // ---------- messages from Bodi's site, other pages and the extension's own pages ----------
  const own = (s) => !!s.url && s.url.startsWith(chrome.runtime.getURL(''));
  async function fromSite(s) { return s.frameId === 0 && isBodiSite(cleanUrl(s.url)); }
  const trusted = async (s) => { if (!own(s) && !(await fromSite(s))) throw new Error("Only Bodi's own site can do that."); };
  const listText = (v) => v.split(/[\n,]/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')).filter((x) => /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(x)).slice(0, 300);
  async function siteSettings() {
    const [s, l] = await Promise.all([host.settings(), host.lists()]);
    return { smartAI: s.aiEnabled, petEnabled: s.companion !== false, limit: s.limit, nudgeLevel: s.nudgeLevel || 'normal', alwaysAllow: l.allow, alwaysBlock: l.block };
  }

  const handlers = {
    'cloud:pair': async (m, s) => { await trusted(s); return pair(m.code); },
    'cloud:code': async (m, s) => { if (!own(s)) throw new Error('Open Bodi from the toolbar to see the code.'); return newCode(); },
    // Today's sites and minutes, for the widget on Home. Shown on the page, never sent to the server.
    'cloud:today': async (m, s) => { await trusted(s); return host.today(); },
    'cloud:unpair': async (m, s) => { await trusted(s); return unpair(); },
    'cloud:poll': async (m, s) => { await trusted(s); if (m.plan) planAt = 0; watch(); return poll(); },
    'cloud:state': async (m, s) => { await trusted(s); return { paired: !!(await pairing()), site: await webUrl() }; },
    'cloud:usage': async (m, s) => {
      if (!own(s)) throw new Error('Open Bodi settings to see this.');
      const p = await pairing();
      return p ? api.usage(p.token, Math.floor(new Date().setHours(0, 0, 0, 0) / 1000)) : null;
    },
    'cloud:set-site': async (m, s) => {
      if (!own(s)) throw new Error('Change this in Bodi settings.');
      const url = cleanUrl(m.url);
      if (m.url && !url) throw new Error('That needs to be an https address.');
      if (url !== (await webUrl())) { await unpair(); await store.set({ webUrl: url }); }
      return url;
    },
    'cloud:settings': async (m, s) => {
      await trusted(s);
      const v = m.settings;
      if (v) {
        await host.setSettings({ ...(typeof v.smartAI === 'boolean' && { aiEnabled: v.smartAI }), ...(typeof v.petEnabled === 'boolean' && { companion: v.petEnabled }),
          ...(LIMITS.includes(v.limit) && { limit: v.limit }), ...(NUDGES.includes(v.nudgeLevel) && { nudgeLevel: v.nudgeLevel }) });
        if (Object.hasOwn(WORK_NOTE, v.work)) await host.setWork(WORK_NOTE[v.work]);
        const l = await host.lists();
        if (v.traps && Array.isArray(v.traps.on) && Array.isArray(v.traps.off)) { // from setting up: only the sites it asked about change
          const on = listText(v.traps.on.join('\n')), off = listText(v.traps.off.join('\n'));
          l.block = [...new Set([...l.block.filter((x) => !off.includes(x)), ...on])];
          l.allow = l.allow.filter((x) => !on.includes(x));
          await host.setLists(l);
        }
        const allow = typeof v.allowText === 'string' ? listText(v.allowText) : l.allow;
        const block = typeof v.blockText === 'string' ? listText(v.blockText) : l.block;
        if (typeof v.allowText === 'string' || typeof v.blockText === 'string') await host.setLists({ allow, block: block.filter((x) => !allow.includes(x)) });
      }
      return siteSettings();
    },
    'cloud:planner': async (m, s) => { await trusted(s); return host.planner.handle(m.request); },
    // For "Tell Bodi what went wrong": the page shows these, and sends them only if the person ticks the box.
    'cloud:recent': async (m, s) => { await trusted(s); return host.recentActions(); },
    'cloud:approval-get': async (m, s) => view(own(s) || (await fromSite(s))),
    'cloud:approval-answer': async (m) => answer(String(m.id || ''), m.approved === true),
  };
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    const h = msg && handlers[msg.type];
    if (!h || sender.id !== chrome.runtime.id) return;
    h(msg, sender).then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e?.message || String(e) }));
    return true;
  });

  return { pairing, event, tick, ask, askKinds, unlock, reminder: (name) => fireReminder(name, host.notify) };
}
