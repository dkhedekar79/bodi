// Bodi's brain. Local only: no network calls, no accounts.
// The service worker can be stopped at any time, so all state lives in chrome.storage.local
// and every handler runs through one queue so reads and writes never overlap.
import {
  DEFAULT_SETTINGS, matchBlocklist, hostOf, siteName, pickDriftLine, LINES,
  dayKey, streak, minLeft, msToMin, emptyDay,
} from './lib/core.js';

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
      if (running && !onBreak) day.off += dt;
      else if (!b) { day.off += dt; t.offOutside = (t.offOutside || 0) + dt; }
    }
  }
  t.at = now;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab || null;
}

function isOffTask(st, tab) {
  if (!tab || !tab.url) return false;
  if (st.block && tab.id === st.block.workTabId) return false;
  return !!matchBlocklist(tab.url, st.settings.blocklist);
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
  const hit = tab && tab.url ? matchBlocklist(tab.url, st.settings.blocklist) : null;

  if (!hit || (b && tab.id === b.workTabId)) {
    if (seen[tab.id]) { delete seen[tab.id]; await setShown(seen); hideOnTab(tab.id); }
    return;
  }
  if (!b) return; // outside a block we only do check-ins (see tick)
  if (b.paused || now < (b.breakUntil || 0) || now < (b.snoozeUntil || 0)) return;
  const host = hostOf(tab.url);
  if ((b.unlocked || []).includes(hit)) return;
  if (!force && seen[tab.id] && seen[tab.id].url === tab.url) return;

  seen[tab.id] = { url: tab.url, at: now };
  await setShown(seen);

  const site = siteName(tab.url);
  const left = minLeft(b, now);
  const mode = st.settings.mode;

  if (mode === 'lock') {
    // Log once per host per block. Undo lets the site through until the block ends.
    if (!st.log.some((e) => e.type === 'blocked' && e.entry === hit && e.blockAt === b.startedAt && !e.undone)) {
      st.log.unshift({ id: newId(), ts: now, type: 'blocked', url: tab.url, title: tab.title || host, host, entry: hit, tabId: tab.id, blockAt: b.startedAt });
    }
    await showOnTab(tab.id, {
      kind: 'lock', layout: 'lock', state: 'lock', text: LINES.lock({ site, minLeft: left }),
      cooldown: st.settings.lockCooldownSeconds,
      buttons: [{ id: 'back', label: 'Ok ok, back', primary: true }, { id: 'unlockStart', label: 'Let me in' }],
    });
    return;
  }

  const buttons = [{ id: 'back', label: 'Ok ok, back', primary: true }];
  if (!b.snoozeUsed) buttons.push({ id: 'snooze', label: '2 more min' });
  await showOnTab(tab.id, {
    kind: 'drift', state: 'nudge',
    text: pickDriftLine({ site, minLeft: left, task: b.task }),
    buttons,
    auto: mode === 'redirect' ? { id: 'back', seconds: st.settings.redirectSeconds } : null,
  });
}

async function closeAndReturn(st, tabId, now) {
  const b = st.block;
  let tab = null;
  try { tab = await chrome.tabs.get(tabId); } catch (e) { return; }
  const host = hostOf(tab.url);
  const entry = matchBlocklist(tab.url, st.settings.blocklist) || host;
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
  };
  st.track.offOutside = 0;
  st.track.at = now;
  await setShown({});
  scheduleBlockAlarms(st.block);
  const day = st.stats[dayKey(now)] || (st.stats[dayKey(now)] = emptyDay());
  day.blocks += 1;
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
  if (info.status === 'loading') { serial(async () => { const s = await shown(); if (s[tabId]) { delete s[tabId]; await setShown(s); } }); }
  if (info.url || info.status === 'complete') serial(() => onTabEvent(tabId));
});
chrome.tabs.onRemoved.addListener((tabId) => serial(async () => {
  const s = await shown(); if (s[tabId]) { delete s[tabId]; await setShown(s); }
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
  return serial(async () => {
    const st = await load();
    if (st.block && !st.block.paused) scheduleBlockAlarms(st.block);
    await tick();
  });
}
chrome.runtime.onInstalled.addListener(() => boot());
chrome.runtime.onStartup.addListener(() => boot());
boot();

// ---------- messages from the popup and from pages ----------
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.type) return;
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
        if (b && !b.paused) {
          b.paused = true; b.remainingMs = Math.max(0, b.endsAt - now); b.pausedAt = now;
          clearBlockAlarms();
          for (const id of Object.keys(await shown())) hideOnTab(+id);
          await setShown({});
        }
        break;
      case 'resume':
        if (b && b.paused) {
          const shift = now - b.pausedAt;
          b.endsAt += shift; b.halfAt += shift; b.paused = false; delete b.remainingMs; delete b.pausedAt;
          scheduleBlockAlarms(b);
        }
        break;
      case 'end':
        await finishBlock(st, now, false);
        break;
      case 'undo': {
        const e = st.log.find((x) => x.id === msg.id);
        if (e && !e.undone) {
          e.undone = true;
          if (b && !b.unlocked.includes(e.entry)) b.unlocked.push(e.entry);
          if (e.type === 'closed') await chrome.tabs.create({ url: e.url, active: true }).catch(() => {});
          else if (e.tabId != null) { hideOnTab(e.tabId); chrome.tabs.reload(e.tabId).catch(() => {}); }
        }
        break;
      }
      case 'bubble-action':
        await bubbleAction(st, msg.id, tabId, now);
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

async function bubbleAction(st, id, tabId, now) {
  const b = st.block;
  const seen = await shown();
  switch (id) {
    case 'back':
      if (tabId != null) await closeAndReturn(st, tabId, now);
      break;
    case 'snooze':
      if (b && !b.snoozeUsed) {
        b.snoozeUsed = true;
        b.snoozeUntil = now + st.settings.snoozeMinutes * MIN;
        chrome.alarms.create('snoozeEnd', { when: b.snoozeUntil });
        if (tabId != null) { delete seen[tabId]; await setShown(seen); }
      }
      break;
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
        const entry = tab ? matchBlocklist(tab.url, st.settings.blocklist) : null;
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
