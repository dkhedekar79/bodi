// Bodi's brain. Local only: no network calls, no accounts.
// The service worker can be stopped at any time, so all state lives in chrome.storage.local
// and every handler runs through one queue so reads and writes never overlap.
import {
  DEFAULT_SETTINGS, DEFAULT_ALLOWLIST, matchBlocklist, hostOf, siteName, pickDriftLine, LINES,
  dayKey, streak, minLeft, msToMin, emptyDay, urlKey, isAllowlisted, neverSend, aiDriftLine, parseSources, deriveTask, shortTitle, siteCategory,
} from './lib/core.js';
import { classifyPage, chatReply, outlineRequest, installId } from './lib/ai.js';
import { parseCommand, tabMatches, wantsDeep } from './lib/commands.js';
import { track } from './lib/track.js';
import { SITE_URL } from './lib/config.js';

const store = chrome.storage.local;
const sess = chrome.storage.session;
const MIN = 60000;

// ---------- state ----------
async function load() {
  const d = await store.get(['block', 'settings', 'stats', 'days', 'log', 'track']);
  return {
    block: d.block || null,
    settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
    stats: d.stats || {},
    days: d.days || [],
    log: d.log || [],
    track: d.track || { at: 0, off: false, offOutside: 0 },
  };
}

async function commit(st) {
  // keep the log and stats from growing forever
  st.log = st.log.slice(0, 100);
  const keys = Object.keys(st.stats).sort();
  while (keys.length > 120) delete st.stats[keys.shift()];
  st.days = st.days.slice(-400);
  await store.set({ block: st.block, stats: st.stats, days: st.days, log: st.log, track: st.track });
  updateBadge(st);
}

let chain = Promise.resolve();
function serial(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch((e) => console.error('[bodi]', e));
  return run;
}

async function shown() { return (await sess.get('shown')).shown || {}; }
async function setShown(s) { await sess.set({ shown: s }); }

// ---------- badge and hover stats ----------
function updateBadge(st, now = Date.now()) {
  const today = st.stats[dayKey(now)] || emptyDay();
  const tip = [
    st.block ? `Bodi: ${minLeft(st.block, now)} min left on ${st.block.task}` : 'Bodi: got your back',
    `${msToMin(today.locked)} min locked in today`,
    `${msToMin(today.off)} min off task`,
    `${streak(st.days, now)} day streak`,
  ].join('\n');
  chrome.action.setTitle({ title: tip });
  if (st.block) {
    const m = minLeft(st.block, now);
    chrome.action.setBadgeBackgroundColor({ color: st.block.paused ? '#6B7F99' : '#F0612A' });
    chrome.action.setBadgeTextColor?.({ color: '#FFFFFF' });
    chrome.action.setBadgeText({ text: st.block.paused ? '||' : `${m}m` });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// ---------- time accounting ----------
// Attributes the time since the last event to whatever was true then.
function account(st, now) {
  const t = st.track;
  if (t.at) {
    const dt = Math.max(0, Math.min(now - t.at, 90 * 1000)); // cap: laptop sleep, worker restarts
    const day = st.stats[dayKey(now)] || (st.stats[dayKey(now)] = emptyDay());
    const b = st.block;
    const running = b && !b.paused && now <= b.endsAt + 5000;
    const onBreak = b && now < (b.breakUntil || 0);
    if (running && !onBreak) day.locked += dt;
    if (t.off) {
      if (running && !onBreak) { day.off += dt; b.offMs = (b.offMs || 0) + dt; }
      else if (!b) { day.off += dt; t.offOutside = (t.offOutside || 0) + dt; }
    }
  }
  t.at = now;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab || null;
}

// The AI's verdict on this page for the rest of the block, if it gave one.
function verdictFor(st, tab) {
  return st.block && tab && tab.url ? (st.block.verdicts || {})[urlKey(tab.url)] || null : null;
}

function isOffTask(st, tab) {
  if (!tab || !tab.url) return false;
  if (st.block && tab.id === st.block.workTabId) return false;
  if (matchBlocklist(tab.url, st.settings.blocklist)) return true;
  const v = verdictFor(st, tab);
  return !!(v && v.on_task === false);
}

// The key we use to let a page through (Undo, Let me in): a blocklist entry, or the exact page for AI verdicts.
function entryFor(st, tab) {
  const hit = matchBlocklist(tab.url, st.settings.blocklist);
  if (hit) return hit;
  const v = verdictFor(st, tab);
  return v && v.on_task === false ? 'ai:' + urlKey(tab.url) : hostOf(tab.url);
}

// ---------- talking to pages ----------
async function showOnTab(tabId, payload) {
  const send = () => chrome.tabs.sendMessage(tabId, { type: 'show', payload });
  try { await send(); return true; } catch (e) { /* content script not there yet */ }
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['shared/bodi-face.js', 'content/bubble.js'] });
    await send();
    return true;
  } catch (e) {
    return false; // chrome:// pages, the Web Store, PDFs. Nothing to do.
  }
}
async function hideOnTab(tabId) { try { await chrome.tabs.sendMessage(tabId, { type: 'hide' }); } catch (e) {} }

function notify(title, message) {
  try {
    chrome.notifications.create('', { type: 'basic', iconUrl: 'icons/icon128.png', title, message, priority: 1 });
  } catch (e) {}
}

function newId() { return Math.random().toString(36).slice(2, 10); }

// ---------- the intervention ----------
async function intervene(st, tab, now, force = false) {
  if (!tab) return;
  const seen = await shown();
  const b = st.block;
  const isWork = b && tab.id === b.workTabId;
  const hit = tab.url ? matchBlocklist(tab.url, st.settings.blocklist) : null;
  const ver = !hit && !isWork ? verdictFor(st, tab) : null;
  const aiOff = !!(ver && ver.on_task === false);

  if ((!hit && !aiOff) || isWork) {
    if (seen[tab.id]) { if (seen[tab.id].kind === 'drift' && !seen[tab.id].acted) track('nudge_action', { action: 'ignore' }); delete seen[tab.id]; await setShown(seen); hideOnTab(tab.id); }
    if (b && !isWork && !hit && !ver) await maybeAskAi(st, tab, now);
    return;
  }
  if (!b) return; // outside a block we only do check-ins (see tick)
  if (b.paused || now < (b.breakUntil || 0) || now < (b.snoozeUntil || 0)) return;
  const host = hostOf(tab.url);
  const entry = entryFor(st, tab);
  if ((b.unlocked || []).includes(entry)) return;
  if (!force && seen[tab.id] && seen[tab.id].url === tab.url) return;

  seen[tab.id] = { url: tab.url, at: now, kind: st.settings.mode === 'lock' ? 'lock' : 'drift' };
  await setShown(seen);

  const site = siteName(tab.url);
  const left = minLeft(b, now);
  const mode = st.settings.mode;
  // Only a coarse site category goes out, never the address.
  track('drift_detected', { source: aiOff ? 'ai' : 'local', category: siteCategory(tab.url) });
  track('nudge_shown', { kind: mode === 'lock' ? 'lock' : 'drift', mode });
  if (mode === 'lock') track('lock');
  const line = aiOff ? aiDriftLine({ why: ver.why, minLeft: left, task: b.task }) : null;
  const onTaskBtn = aiOff ? [{ id: 'ontask', label: "It's for the task" }] : [];

  if (mode === 'lock') {
    // Log once per page or site per block. Undo lets it through until the block ends.
    if (!st.log.some((e) => e.type === 'blocked' && e.entry === entry && e.blockAt === b.startedAt && !e.undone)) {
      st.log.unshift({ id: newId(), ts: now, type: 'blocked', url: tab.url, title: tab.title || host, host, entry, tabId: tab.id, blockAt: b.startedAt });
    }
    await showOnTab(tab.id, {
      kind: 'lock', layout: 'lock', state: 'lock', text: line || LINES.lock({ site, minLeft: left }),
      cooldown: st.settings.lockCooldownSeconds,
      buttons: [{ id: 'back', label: 'Ok ok, back', primary: true }, { id: 'unlockStart', label: 'Let me in' }, ...onTaskBtn],
    });
    return;
  }

  const buttons = [{ id: 'back', label: 'Ok ok, back', primary: true }];
  if (!b.snoozeUsed) buttons.push({ id: 'snooze', label: '2 more min' });
  buttons.push(...onTaskBtn);
  await showOnTab(tab.id, {
    kind: 'drift', state: 'nudge',
    text: line || pickDriftLine({ site, minLeft: left, task: b.task }),
    buttons,
    auto: mode === 'redirect' ? { id: 'back', seconds: st.settings.redirectSeconds } : null,
  });
}

// ---------- grey zone: ask the AI, but only when local rules can't decide ----------
const pendingAi = new Set();
let aiBackoffUntil = 0;
const GREY_DELAY_MS = 4000; // wait a beat, so clicking around doesn't burn checks

async function maybeAskAi(st, tab, now) {
  const b = st.block;
  const set = st.settings;
  if (!set.aiEnabled || !b || b.paused || tab.incognito) return;
  if (!tab.url || !/^https?:/.test(tab.url) || now < aiBackoffUntil) return;
  const key = urlKey(tab.url);
  if ((b.verdicts || {})[key] || pendingAi.has(key)) return;
  if (neverSend(tab.url)) return;
  const work = b.workTabId != null ? await chrome.tabs.get(b.workTabId).catch(() => null) : null;
  if (isAllowlisted(tab.url, work && work.url, set.allowlist || DEFAULT_ALLOWLIST)) return;
  const { aiOffDay } = await store.get('aiOffDay');
  if (aiOffDay === dayKey(now)) return; // out of checks for today

  pendingAi.add(key);
  setTimeout(() => askAi(tab.id, key).catch((e) => console.error('[bodi]', e)).finally(() => pendingAi.delete(key)), GREY_DELAY_MS);
}

async function askAi(tabId, key) {
  // Three steps. The slow network call in the middle runs outside the queue, so a click on
  // "Ok ok, back" is never stuck waiting behind a classification.
  const pre = await serial(async () => {
    const st = await load();
    const b = st.block;
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!b || b.paused || !tab || urlKey(tab.url) !== key || !tab.active) return null; // they moved on
    if ((b.verdicts || {})[key]) return null;
    return { task: b.task, title: tab.title || '' };
  });
  if (!pre) return;

  let excerpt = '';
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 500) });
    excerpt = (r && r.result) || '';
  } catch (e) { /* page won't let us read it: title and URL are still enough */ }
  const r = await classifyPage({ task: pre.task, url: key, title: pre.title, excerpt });

  await serial(async () => {
    const now = Date.now();
    const st = await load();
    const b = st.block;
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (r.ok && b) {
      b.verdicts = b.verdicts || {};
      b.verdicts[key] = { on_task: r.on_task, why: r.why, at: now };
      const keys = Object.keys(b.verdicts);
      if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete b.verdicts[k];
      account(st, now);
      if (!r.on_task && tab && urlKey(tab.url) === key) { st.track.off = true; await intervene(st, tab, now); }
      await commit(st);
      return;
    }
    // Fail open: if the AI can't help, Bodi treats the page as fine. Timer and blocking still work.
    if (r.code === 'budget') {
      await store.set({ aiOffDay: dayKey(now) });
      await showOnTab(tabId, { kind: 'info', state: 'watch', text: r.line, ttl: 9, buttons: [{ id: 'dismiss', label: 'Ok' }] });
    } else if (r.code === 'rate') aiBackoffUntil = now + 60000;
    else if (r.code !== 'unconfigured') aiBackoffUntil = now + 5 * 60000;
    else aiBackoffUntil = now + 10 * 60000;
  });
}

async function closeAndReturn(st, tabId, now) {
  const b = st.block;
  let tab = null;
  try { tab = await chrome.tabs.get(tabId); } catch (e) { return; }
  const host = hostOf(tab.url);
  const entry = entryFor(st, tab);
  st.log.unshift({ id: newId(), ts: now, type: 'closed', url: tab.url, title: tab.title || host, host, entry, tabId, blockAt: b ? b.startedAt : 0 });

  let work = null;
  if (b && b.workTabId != null && b.workTabId !== tabId) {
    try { work = await chrome.tabs.get(b.workTabId); } catch (e) { work = null; }
  }
  if (!work) {
    const others = (await chrome.tabs.query({ windowId: tab.windowId })).filter((t) => t.id !== tabId);
    work = others.find((t) => !matchBlocklist(t.url || '', st.settings.blocklist)) || others[0] || null;
  }
  if (work) {
    await chrome.windows.update(work.windowId, { focused: true }).catch(() => {});
    await chrome.tabs.update(work.id, { active: true }).catch(() => {});
  } else {
    await chrome.tabs.create({ url: 'chrome://newtab', windowId: tab.windowId }).catch(() => {});
  }
  await chrome.tabs.remove(tabId).catch(() => {});
}

// ---------- blocks ----------
async function pauseBlock(st, now) {
  const b = st.block;
  if (!b || b.paused) return false;
  b.paused = true; b.remainingMs = Math.max(0, b.endsAt - now); b.pausedAt = now;
  clearBlockAlarms();
  for (const id of Object.keys(await shown())) hideOnTab(+id);
  await setShown({});
  return true;
}

function resumeBlock(st, now) {
  const b = st.block;
  if (!b || !b.paused) return false;
  const shift = now - b.pausedAt;
  b.endsAt += shift; b.halfAt += shift; b.paused = false; delete b.remainingMs; delete b.pausedAt;
  scheduleBlockAlarms(b);
  return true;
}

async function startBlock(st, { task, workTabId, length }, now) {
  if (st.block) return;
  const len = Math.max(1, Math.round(length || 25));
  st.block = {
    task: (task || '').trim() || 'your work',
    workTabId: workTabId ?? null,
    length: len,
    startedAt: now,
    endsAt: now + len * MIN,
    halfAt: now + (len * MIN) / 2,
    halfShown: false,
    paused: false,
    snoozeUsed: false,
    snoozeUntil: 0,
    breakUntil: 0,
    unlocked: [],
    verdicts: {},
  };
  st.track.offOutside = 0;
  st.track.at = now;
  await setShown({});
  scheduleBlockAlarms(st.block);
  const day = st.stats[dayKey(now)] || (st.stats[dayKey(now)] = emptyDay());
  day.blocks += 1;
  track('lock_in_start', { length: len });
  track('action_run', { tool: 'start_block', success: true });
}

function scheduleBlockAlarms(b) {
  chrome.alarms.create('end', { when: b.endsAt });
  if (!b.halfShown) chrome.alarms.create('half', { when: b.halfAt });
}
function clearBlockAlarms() { ['end', 'half', 'snoozeEnd', 'breakEnd'].forEach((n) => chrome.alarms.clear(n)); }

async function finishBlock(st, now, completed) {
  const b = st.block;
  if (!b) return;
  const day = st.stats[dayKey(now)] || (st.stats[dayKey(now)] = emptyDay());
  if (completed) {
    day.finished += 1;
    const k = dayKey(now);
    if (!st.days.includes(k)) st.days.push(k);
  }
  if (completed) track('block_complete', { length: b.length, minutes_off: msToMin(b.offMs || 0) });
  else track('block_abandon', { minutes_done: msToMin(Math.max(0, now - b.startedAt)), length: b.length });
  st.block = null;
  st.track.offOutside = 0;
  clearBlockAlarms();
  const tab = await activeTab();
  if (completed) {
    notify('Bodi', LINES.done);
    if (tab) {
      await showOnTab(tab.id, {
        kind: 'done', state: 'proud', text: LINES.done, ttl: 12,
        buttons: [{ id: 'another', label: 'One more', primary: true }, { id: 'dismiss', label: 'Thanks, Bodi' }],
        task: b.task, length: b.length,
      });
    }
  }
  // clear drift bubbles and locks everywhere
  const seen = await shown();
  for (const id of Object.keys(seen)) { if (!tab || +id !== tab.id || !completed) hideOnTab(+id); }
  await setShown({});
}

// ---------- the heartbeat ----------
async function tick(now = Date.now()) {
  const st = await load();
  account(st, now);
  const b = st.block;
  if (b && !b.paused && now >= b.endsAt) {
    await finishBlock(st, now, true);
  } else if (b && !b.paused && !b.halfShown && now >= b.halfAt) {
    await showHalfway(st, now);
  }
  const tab = await activeTab();
  st.track.off = isOffTask(st, tab);
  if (tab && st.block) await intervene(st, tab, now);
  await maybeCheckin(st, tab, now);
  await commit(st);
}

async function showHalfway(st, now) {
  const b = st.block;
  b.halfShown = true;
  chrome.alarms.clear('half');
  notify('Bodi', LINES.half);
  const tab = await activeTab();
  if (tab) {
    await showOnTab(tab.id, {
      kind: 'half', state: 'setup', text: LINES.half, ttl: 25,
      buttons: [{ id: 'break', label: 'Take 5', primary: true }, { id: 'dismiss', label: 'Keep going' }],
    });
  }
}

async function maybeCheckin(st, tab, now) {
  if (st.block || !tab || !st.track.off) return;
  const limit = st.settings.checkinMinutes * MIN;
  if ((st.track.offOutside || 0) < limit) return;
  const mins = st.settings.checkinMinutes;
  st.track.offOutside = 0;
  await showOnTab(tab.id, {
    kind: 'checkin', state: 'nudge', text: LINES.checkin(mins), ttl: 40,
    buttons: [{ id: 'start20', label: "I'm in", primary: true }, { id: 'dismiss', label: 'Not now' }],
  });
}

// Run when a tab changes or gets focus.
async function onTabEvent(_tabId, now = Date.now()) {
  const st = await load();
  account(st, now);
  const tab = await activeTab();
  st.track.off = isOffTask(st, tab);
  if (tab) await intervene(st, tab, now);
  await maybeCheckin(st, tab, now);
  await commit(st);
}

// ---------- events ----------
chrome.tabs.onActivated.addListener(() => serial(() => onTabEvent(null)));
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading') { serial(async () => { const s = await shown(); if (s[tabId]) { if (s[tabId].kind === 'drift' && !s[tabId].acted) track('nudge_action', { action: 'ignore' }); delete s[tabId]; await setShown(s); } }); }
  if (info.url || info.status === 'complete') serial(() => onTabEvent(tabId));
});
chrome.tabs.onRemoved.addListener((tabId) => serial(async () => {
  const s = await shown(); if (s[tabId]) { if (s[tabId].kind === 'drift' && !s[tabId].acted) track('nudge_action', { action: 'ignore' }); delete s[tabId]; await setShown(s); }
}));
chrome.windows.onFocusChanged.addListener(() => serial(() => onTabEvent(null)));

chrome.alarms.onAlarm.addListener((a) => serial(async () => {
  const now = Date.now();
  if (a.name === 'tick' || a.name === 'end' || a.name === 'half') return tick(now);
  if (a.name === 'snoozeEnd' || a.name === 'breakEnd') {
    if (a.name === 'breakEnd') notify('Bodi', LINES.back);
    const st = await load();
    account(st, now);
    const tab = await activeTab();
    st.track.off = isOffTask(st, tab);
    if (tab && st.block) await intervene(st, tab, now, true);
    await commit(st);
  }
}));

function boot() {
  chrome.alarms.create('tick', { periodInMinutes: 0.5 });
  installId(); // make the anonymous install ID now, once
  return serial(async () => {
    const st = await load();
    if (st.block && !st.block.paused) scheduleBlockAlarms(st.block);
    await tick();
  });
}
chrome.runtime.onInstalled.addListener(async (d) => {
  if (d.reason === 'install') {
    track('install');
    // The "you're in" page links this install to the visitor who came from the site, with no personal data.
    const { dev } = await store.get('dev');
    if (!(dev && dev.noWelcome)) chrome.tabs.create({ url: `${SITE_URL}welcome.html?x=${await installId()}` });
  }
  boot();
});
chrome.runtime.onStartup.addListener(() => boot());
boot();

// ---------- messages from the popup and from pages ----------
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.type || msg.type === 'chat-send') return; // chat has its own listener below
  serial(async () => {
    const now = Date.now();
    const st = await load();
    account(st, now);
    const b = st.block;
    const tabId = sender.tab ? sender.tab.id : null;
    let result = { ok: true };

    switch (msg.type) {
      case 'start':
        await startBlock(st, msg, now);
        break;
      case 'pause':
        await pauseBlock(st, now);
        break;
      case 'resume':
        resumeBlock(st, now);
        break;
      case 'open-chat':
        await openChat();
        break;
      case 'setup-essay':
        result = await setupEssay(st, msg, now);
        break;
      case 'undo-batch': {
        const group = st.log.filter((e) => e.batch === msg.batch && !e.undone);
        if (group.length) track('undo', { action: 'close_tabs' });
        for (const e of group) { e.undone = true; await chrome.tabs.create({ url: e.url, active: false }).catch(() => {}); }
        break;
      }
      case 'end':
        await finishBlock(st, now, false);
        break;
      case 'undo': {
        const e = st.log.find((x) => x.id === msg.id);
        if (e && !e.undone) {
          e.undone = true;
          track('undo', { action: e.type === 'closed' ? 'close_tabs' : 'unblock' });
          if (b && e.entry && !e.cmd && !b.unlocked.includes(e.entry)) b.unlocked.push(e.entry);
          if (e.type === 'closed') await chrome.tabs.create({ url: e.url, active: true }).catch(() => {});
          else if (e.tabId != null) { hideOnTab(e.tabId); chrome.tabs.reload(e.tabId).catch(() => {}); }
        }
        break;
      }
      case 'bubble-action':
        await bubbleAction(st, msg.id, tabId, now, msg.auto);
        break;
      default:
        result = { ok: false };
    }
    st.track.off = isOffTask(st, await activeTab());
    await commit(st);
    reply(result);
  });
  return true;
});

async function bubbleAction(st, id, tabId, now, auto) {
  const b = st.block;
  const seen = await shown();
  const secs = tabId != null && seen[tabId] ? Math.round((now - seen[tabId].at) / 1000) : undefined; // how long the nudge was on screen
  if (tabId != null && seen[tabId] && ['back', 'snooze', 'ontask', 'unlockStart', 'unlockNow'].includes(id)) { seen[tabId].acted = true; await setShown(seen); }
  switch (id) {
    case 'back':
      if (auto) track('redirect', { seconds: secs }); else track('nudge_action', { action: 'back', seconds: secs });
      track('action_run', { tool: 'close_tabs_except', success: true });
      if (tabId != null) await closeAndReturn(st, tabId, now);
      break;
    case 'snooze':
      track('nudge_action', { action: 'snooze', seconds: secs });
      if (b && !b.snoozeUsed) {
        b.snoozeUsed = true;
        b.snoozeUntil = now + st.settings.snoozeMinutes * MIN;
        chrome.alarms.create('snoozeEnd', { when: b.snoozeUntil });
        if (tabId != null) { delete seen[tabId]; await setShown(seen); }
      }
      break;
    case 'ontask': {
      // "It's for the task": the user overrides the AI for this page, for the rest of the block.
      const tab = tabId != null ? await chrome.tabs.get(tabId).catch(() => null) : null;
      if (b && tab) { b.verdicts = b.verdicts || {}; b.verdicts[urlKey(tab.url)] = { on_task: true, why: 'you said so', at: now, user: true }; }
      break;
    }
    case 'break':
      if (b) {
        b.breakUntil = now + st.settings.breakMinutes * MIN;
        chrome.alarms.create('breakEnd', { when: b.breakUntil });
      }
      break;
    case 'start20': {
      if (b) break;
      const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
      const work = tabs.find((t) => t.id !== tabId && t.url && !matchBlocklist(t.url, st.settings.blocklist)) || null;
      await startBlock(st, { task: 'getting back on track', workTabId: work ? work.id : null, length: 20 }, now);
      st.track.off = false;
      const tab = tabId != null ? await chrome.tabs.get(tabId).catch(() => null) : null;
      if (tab) await intervene(st, tab, now, true);
      break;
    }
    case 'another': {
      if (b) break;
      const last = (await store.get('lastBlock')).lastBlock;
      const tab = await activeTab();
      await startBlock(st, { task: last ? last.task : '', workTabId: tab ? tab.id : null, length: last ? last.length : 25 }, now);
      break;
    }
    case 'unlockStart':
      if (tabId != null) { seen[tabId] = { ...(seen[tabId] || {}), unlockAt: now }; await setShown(seen); }
      break;
    case 'unlockNow': {
      const cd = st.settings.lockCooldownSeconds * 1000;
      const rec = tabId != null ? seen[tabId] : null;
      if (b && rec && rec.unlockAt && now - rec.unlockAt >= cd - 2000) {
        const tab = await chrome.tabs.get(tabId).catch(() => null);
        const entry = tab ? entryFor(st, tab) : null;
        track('unlock_early');
        if (entry && !b.unlocked.includes(entry)) b.unlocked.push(entry);
        const e = st.log.find((x) => x.type === 'blocked' && x.entry === entry && x.blockAt === b.startedAt && !x.undone);
        if (e) e.undone = true;
        for (const k of Object.keys(seen)) if (+k === tabId) delete seen[k];
        await setShown(seen);
      }
      break;
    }
    default: // dismiss
  }
}

// remember the last block so "One more" can repeat it
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.block && ch.block.newValue) {
    const v = ch.block.newValue;
    store.set({ lastBlock: { task: v.task === 'your work' ? '' : v.task, length: v.length } });
  }
});

// ---------- chat with Bodi (Alt+Space) ----------
const CHAT_FILES = ['shared/bodi-face.js', 'content/chat.js'];

async function openChat() {
  const tab = await activeTab();
  if (!tab) return;
  track('chat_open');
  const send = () => chrome.tabs.sendMessage(tab.id, { type: 'chat-toggle' });
  try { await send(); return; } catch (e) { /* not injected yet */ }
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: CHAT_FILES });
    await send();
  } catch (e) {
    notify('Bodi', "I can't open here. Try a normal web page.");
  }
}
chrome.commands.onCommand.addListener((cmd) => { if (cmd === 'open-chat') serial(openChat); });

const plural = (n) => (n === 1 ? 'minute' : 'minutes');

// Built-in commands. They never touch the network.
async function localCommand(text, senderTab) {
  const cmd = parseCommand(text);
  if (!cmd) return null;
  const now = Date.now();
  const st = await load();
  account(st, now);
  const b = st.block;
  let reply;
  switch (cmd.type) {
    case 'time':
      reply = !b ? 'No block running. Open me from the toolbar and say what you are getting done.'
        : `${b.paused ? 'Paused. ' : ''}${minLeft(b, now)} ${plural(minLeft(b, now))} left on ${b.task}.`;
      break;
    case 'pause':
      reply = !b ? 'Nothing to pause. No block running.'
        : b.paused ? "Already paused. Say 'resume' when you're ready."
        : (await pauseBlock(st, now), "Paused. Say 'resume' when you're ready.");
      break;
    case 'resume':
      reply = !b ? 'No block running.' : !b.paused ? `Already going. ${minLeft(b, now)} ${plural(minLeft(b, now))} left.`
        : (resumeBlock(st, now), `Back at it. ${minLeft(b, now)} ${plural(minLeft(b, now))} left.`);
      break;
    case 'close_but':
      reply = await closeAllBut(st, cmd.arg, senderTab, now);
      break;
    case 'undo':
      reply = await undoLastBatch(st);
      break;
  }
  await commit(st);
  return { ok: true, reply, local: true };
}

async function closeAllBut(st, keyword, senderTab, now) {
  const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
  const b = st.block;
  const matches = tabs.filter((t) => tabMatches(keyword, t));
  if (!matches.length) return `I don't see any ${keyword} tabs, so I closed nothing.`;
  const keep = new Set(matches.map((t) => t.id));
  tabs.filter((t) => t.pinned || (senderTab && t.id === senderTab.id) || (b && t.id === b.workTabId)).forEach((t) => keep.add(t.id));
  const toClose = tabs.filter((t) => !keep.has(t.id));
  if (!toClose.length) return `Nothing else is open besides ${keyword}.`;
  const batch = newId();
  for (const t of toClose) {
    const host = hostOf(t.url);
    st.log.unshift({ id: newId(), ts: now, type: 'closed', cmd: true, batch, url: t.url, title: t.title || host, host, entry: host, tabId: t.id, blockAt: b ? b.startedAt : 0 });
  }
  // make sure they land somewhere sensible
  const active = tabs.find((t) => t.active);
  if (active && !keep.has(active.id)) await chrome.tabs.update(matches[0].id, { active: true }).catch(() => {});
  await chrome.tabs.remove(toClose.map((t) => t.id)).catch(() => {});
  track('action_run', { tool: 'close_tabs_except', success: true });
  return `Closed ${toClose.length} ${toClose.length === 1 ? 'tab' : 'tabs'}. Say 'undo' and I'll bring them back.`;
}

async function undoLastBatch(st) {
  const last = st.log.find((e) => e.cmd && !e.undone);
  if (!last) return 'Nothing to undo.';
  const group = st.log.filter((e) => e.batch === last.batch && !e.undone);
  for (const e of group) {
    e.undone = true;
    await chrome.tabs.create({ url: e.url, active: false }).catch(() => {});
  }
  return `Brought back ${group.length} ${group.length === 1 ? 'tab' : 'tabs'}.`;
}

// Everything else goes to the Worker, outside the queue because it's slow.
async function chatAi(msg, senderTab) {
  const st = await load();
  const b = st.block;
  const messages = (Array.isArray(msg.history) ? msg.history : []).slice(-8);
  const last = messages[messages.length - 1];
  const r = await chatReply({
    task: b ? b.task : '',
    minLeft: b ? minLeft(b, Date.now()) : null,
    pageTitle: senderTab ? senderTab.title : '',
    messages,
    deep: !!(last && wantsDeep(last.content)),
  });
  if (r.ok) return { ok: true, reply: r.reply };
  const line = r.code === 'unconfigured' ? "I can't reach my brain yet. The timer and blocking work fine." : r.line || 'I lost my train of thought. Try me again in a minute.';
  return { ok: false, reply: line };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== 'chat-send') return;
  (async () => {
    const text = String(msg.text || '').slice(0, 800);
    const local = await serial(() => localCommand(text, sender.tab));
    track('chat_sent', { local: !!local, deep: wantsDeep(text), command: local ? (parseCommand(text) || {}).type : undefined });
    reply(local || (await chatAi({ ...msg, text }, sender.tab)));
  })().catch(() => reply({ ok: false, reply: 'I lost my train of thought. Try me again in a minute.' }));
  return true;
});

// ---------- essay setup recipe ----------
// One recipe, done well: new Doc, sources in a tab group named after the task, unrelated tabs
// closed (with undo), an outline in the side panel. The tab work needs no AI at all.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setupEssay(st, msg, now) {
  const prompt = String(msg.prompt || '').trim().slice(0, 6000);
  if (prompt.length < 20) { track('setup_run', { recipe: 'essay', success: false, error: 'no_prompt' }); return { ok: false, line: 'Paste the prompt or rubric first. A sentence or two is enough.' }; }
  const task = String(msg.task || '').trim().slice(0, 60) || deriveTask(prompt);
  const sources = parseSources(msg.sources);
  const { dev } = await store.get('dev');
  const docsUrl = (dev && dev.docsUrl) || 'https://docs.new';

  const before = await chrome.tabs.query({ lastFocusedWindow: true });
  const doc = await chrome.tabs.create({ url: docsUrl, active: true });
  const srcTabs = [];
  for (const u of sources) srcTabs.push(await chrome.tabs.create({ url: u, active: false, windowId: doc.windowId }));

  let groupId = null;
  if (srcTabs.length) {
    try {
      groupId = await chrome.tabs.group({ tabIds: srcTabs.map((t) => t.id), createProperties: { windowId: doc.windowId } });
      await chrome.tabGroups.update(groupId, { title: shortTitle(task), color: 'orange' });
    } catch (e) { groupId = null; }
  }

  // Unrelated = not pinned, not an extension page, not allowlisted (Docs, Canvas, ...), not a site you gave as a source.
  const allow = st.settings.allowlist || DEFAULT_ALLOWLIST;
  const srcHosts = sources.map((u) => hostOf(u));
  const related = (t) => {
    const url = t.url || t.pendingUrl || '';
    if (t.pinned || url.startsWith('chrome-extension://')) return true;
    if (!/^https?:/.test(url)) return !/^chrome:\/\/newtab/.test(url); // keep settings pages, close the empty new tab
    const h = hostOf(url);
    return isAllowlisted(url, 'https://docs.google.com/', allow) || srcHosts.some((s) => h === s || h.endsWith('.' + s));
  };
  const toClose = before.filter((t) => !related(t));
  const batch = newId();
  for (const t of toClose) {
    const host = hostOf(t.url);
    if (!/^https?:/.test(t.url || '')) continue; // an empty new tab isn't worth an undo entry
    st.log.unshift({ id: newId(), ts: now, type: 'closed', cmd: true, batch, url: t.url, title: t.title || host, host, entry: host, tabId: t.id, blockAt: st.block ? st.block.startedAt : 0 });
  }
  if (toClose.length) await chrome.tabs.remove(toClose.map((t) => t.id)).catch(() => {});

  let blockStarted = false;
  if (msg.startBlock !== false && !st.block) {
    await startBlock(st, { task, workTabId: doc.id, length: msg.length || 45 }, now);
    blockStarted = true;
  }

  const closed = toClose.filter((t) => /^https?:/.test(t.url || '')).length;
  await store.set({ essay: { status: 'working', task, at: now, sources, closed, batch: closed ? batch : null, docTabId: doc.id, groupId, blockStarted } });
  // The outline takes a few seconds. Don't make the queue wait for it.
  track('setup_run', { recipe: 'essay', success: true });
  runOutline({ task, prompt, sources, srcTabIds: srcTabs.map((t) => t.id), at: now }).catch((e) => console.error('[bodi]', e));
  return { ok: true, task, docTabId: doc.id, sources: sources.length, closed, groupId, blockStarted };
}

async function runOutline({ task, prompt, sources, srcTabIds, at }) {
  // give the source tabs a moment to load, so the outline can use their real titles
  const deadline = Date.now() + 3000;
  let tabs = [];
  while (Date.now() < deadline) {
    tabs = await Promise.all(srcTabIds.map((id) => chrome.tabs.get(id).catch(() => null)));
    if (tabs.every((t) => !t || t.status === 'complete')) break;
    await sleep(250);
  }
  const withTitles = sources.map((url, i) => ({ url, title: (tabs[i] && tabs[i].title && tabs[i].title !== url ? tabs[i].title : hostOf(url)) }));
  const r = await outlineRequest({ prompt, sources: withTitles });
  const cur = (await store.get('essay')).essay;
  if (!cur || cur.at !== at) return; // they started another setup meanwhile
  if (r.ok && r.thesis && Array.isArray(r.sections) && r.sections.length) {
    await store.set({ essay: { ...cur, status: 'ready', outline: { thesis: r.thesis, sections: r.sections, first_step: r.first_step }, sources: withTitles, doneAt: Date.now() } });
    notify('Bodi', 'Outline is ready. Check the side panel.');
  } else {
    const line = r.code === 'unconfigured' ? "I can't reach my brain yet, so no outline. Your doc and tabs are ready." : (!r.ok && r.line) || 'I lost my train of thought. Try me again in a minute.';
    await store.set({ essay: { ...cur, status: 'error', line, code: r.code, doneAt: Date.now() } });
  }
}
