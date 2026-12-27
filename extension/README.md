# Bodi, the Chrome extension

Lock-in, drift and redirect. Everything lives in `chrome.storage.local`. No account is needed: blocks, blocking and stats work offline. Two things use the network: Bodi's AI Worker (smart drift, chat, set-ups) and, if you connect it, Bodi's website (the `web/` folder).

## Load it unpacked

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `extension/` folder.

Testers download `web/public/bodi-extension.zip` instead. Run `node extension/pack.mjs` after any change here to rebuild it (add `--store bodi-store.zip` for the Chrome Web Store upload).
4. Pin Bodi from the puzzle-piece menu so the badge shows your minutes left.

After you change code, click the refresh arrow on Bodi's card in `chrome://extensions`.

## What it does

- **Lock in.** Popup: task name, work tab (this tab by default), 25, 45 or 90 minutes. The badge shows minutes left. Hover the toolbar icon for today's numbers.
- **Drift.** Open a blocked site during a block and Bodi's bubble shows up bottom-right with a random line. **Ok ok, back** closes the tab and focuses your work tab. **2 more min** snoozes once per block.
- **He gets firmer by himself.** Nothing to set up: the first time you drift he nudges, the second time (or if you stay 45 seconds) he takes you back to your work, and from the third he locks what pulled you away until the block ends. A locked site shows Bodi's own page instead. **It's for the task** clears that drift and he remembers the page for the block.
- **Asking to get in.** On that page, say what you need and for how long. He says yes, yes for less, asks one thing back, or no; after two noes for a site he stops discussing it until the block ends. The clock starts when you go in, and a small timer stays on the page. He compares each page's title and address with what you said (local rules first, then the website's AI): one warning, "It is, honest" works once, then he shuts it. Without the website, `lib/pass.js` decides by simple rules. Ending the block still opens everything.
- **How far may he go?** (Rules) Stop at a nudge, stop at taking you back, or go all the way to a lock (the default). Free stops at the nudge.
- **Check-ins.** 25 minutes on blocked sites outside a block: "You've been off task for 25 minutes. Quick 20-minute block?"
- **Breaks.** Halfway: "Halfway. Take 5, I'll call you back." (Take 5 stops the block's clock and the drift checks for 5 minutes, then carries on by itself.) At the end: "Block done. Proud of you."
- **Streak.** Days in a row with at least one finished block. An empty today doesn't zero it until tomorrow ends.
- **Action log.** Every tab Bodi closed or blocked, with Undo. Undo reopens the tab and lets that site through until the block ends.
- **Pause.** Pauses the timer and the drift checks.

Default blocklist: `youtube.com/shorts`, `tiktok.com`, `instagram.com`, `reddit.com`, `x.com`, `netflix.com`. Edit it in Settings. An entry with a path (`youtube.com/shorts`) only matches that path. Regular YouTube is untouched.

## Smart drift (AI, optional)

Local rules decide first: the blocklist, then the allowlist (your work tab's site, Google Docs and friends, Canvas, Notion, search engines). Only a page that neither list covers is a grey zone. Bodi then waits 4 seconds (so clicking around doesn't burn checks) and asks the Worker once, with your task name, the page address, its title and the first 500 characters of its text. The verdict is cached per page for the rest of the block, so the same page is never checked twice. A YouTube lecture on your subject passes; a random video gets the bubble, with the reason ("Unrelated entertainment video. 18 minutes left on the intro.") and an **It's for the task** button to overrule him.

- Off by default. Turn it on in Settings, where you also see "AI checks used today: 7 of 20" and edit the allowlist.
- Never sent: private windows, mail, banking and messaging sites.
- If the AI is unreachable or out of budget, Bodi fails open. He treats the page as fine, says so once ("I'm out of juice for today. Timer and blocking still work."), and the timer and blocklist keep working.
- No key in the extension. Set `WORKER_URL` and `SHARED_SECRET` in `lib/config.js` after you deploy `worker/` (see `worker/README.md`). To test against a local Worker without editing code, run this in the service worker console: `chrome.storage.local.set({dev:{workerUrl:'http://localhost:8787', secret:'x'}})`.

## Chat with Bodi (⌥ Space)

Press **⌥ Space** (Alt+Space on Windows and Linux) on any normal web page, or use **Talk to Bodi** in the popup. Esc closes it. Bodi knows your task, the time left and the page title, and nothing else. Replies are three sentences or fewer. Plain chat uses Haiku with Bodi's persona prompt cached; "check my thesis" style questions use Sonnet (a small daily allowance, then it quietly drops to Haiku).

Built-in commands run locally with no AI call and no cost:

| Say | Bodi does |
| --- | --- |
| `how long left` | Tells you the time left on the block |
| `pause` / `resume` | Pauses or resumes the timer and drift checks |
| `close everything but Docs` | Closes every tab in this window except ones matching "Docs" (by site or title), pinned tabs, your work tab and the tab you're typing in. Each closed tab goes in the action log. |
| `undo` | Brings back the tabs from the last "close everything" |

If Chrome says the shortcut is taken (Alt+Space is the window menu on some Windows setups), set your own at `chrome://extensions/shortcuts`. The free plan has no chat; on the free plan Bodi says "I'm out of juice for today. Timer and blocking still work."

## Bodi on your screen

A small Bodi sits on every page (turn him off in Settings). **Drag him anywhere**; he stays there on every page. **Hover** for the live timer, today's locked-in time, sessions, streak and how much of it was on task. **Click** to chat with him; the conversation follows you from tab to tab until Chrome closes. **Hide** in the chat turns him off everywhere.

- **He speaks up on his own, even with nothing due.** The first time each day he asks "What do you need to get done by the end of today?" and turns your answer into today's list. After that, every so often (you choose: never, gently, normally, a lot), he checks in: "Can we do something more productive?" when you're drifting, "Still on the list: econ essay. Want me to set it up?" when you've got tasks, or "What needs to get done?" when you don't. He never interrupts you while you're actually working.
- A green dot means he's watching your window. Orange means you're off task.
- **Chat** opens from the card, or with the shortcut: **Ctrl+Command+B on a Mac**, Alt+Space elsewhere (change it at `chrome://extensions/shortcuts`).

## The Bodi app

One app, in one light look (white and pale ice, ink text, Young Serif headings, blue only for buttons and links). Open it from the popup's arrow, Bodi's card, or Chrome's "Extension options".

- **Onboarding** opens on install: meet Bodi, what you work on (saved as a Memory note), your traps (one-tap lists), how hard he pushes, check-ins, pin him, then your first block. Answers save as you go; Skip any time; rerun from Settings.
- **Home**: Bodi's line for right now, the Lock-in composer (25/45/90 or a custom length; it suggests the length you finish most), today's list with Lock in and Set me up on each item, live tiles, what's next (your next scheduled block, your last recap), where today went.
- **Focus**: the running block full screen. Timer ring, pause, end, drifts and time off task this block, and everything Bodi closed with undo. Starting a block anywhere jumps here.
- **Recap**: when a block ends. Focused time, drifts, tabs closed, streak, a line from Bodi, then another block or a 5 minute break. The block-done bubble has a See recap button.
- **Set up**: Anything (the planner), Essay (the MLA/APA recipe) and Recipes (what Bodi learned about how you like each kind of job, editable).
- **Insights**: the weekly three-liner (one win, one pattern, one change), today to the second, 7 and 30 days, the hours chart, day by day, sites, kinds of site, time per task, a 4:5 streak card to download and post, export CSV/JSON, delete.
- **Memory**: Bodi's notes on you, each with how he knows it ("from 14 blocks"): best hour, drift hour, biggest trap (with Block it), how often you finish and which length sticks, your skip day. Hide any of them. Plus notes you write yourself, which chat gets as context (2,000 characters max). The learned notes never leave the browser.
- **Rules**: how far he may go, one-tap lists, check-in timing, your own lists, and **scheduled blocks** (days, time, length, task) that start by themselves once a day.
- **Settings**: Bodi on screen and check-in frequency, smart help with a usage meter, Google, privacy, start over.

Everything new here (recaps, notes, the three-liner, schedules) is plain math on data Bodi already keeps (`lib/insights.js`, unit tested). No extra AI calls.

## Knowing what you're doing

Bodi counts time per site (names only, on your device, nothing while you're idle) and how engaged you are (counts of clicks, key presses and scrolls, never what you typed or clicked). Drift is decided in three steps: **free local checks first** (blocklist, allowlist, and whether the page's title and address match your task or look like entertainment), then the AI for pages still unclear.

- **Redirect goes to the right tab**, not the newest one: it scores your tabs by how well they fit the task, how long you really worked in them, and how recently you used them. A textbook you spent 25 minutes in beats an inbox you opened a second ago. It also closes **every** distraction in the window, each in the log with an undo.
- **Lock mode really locks**: the blocklist is blocked at the network level (declarativeNetRequest) for the whole block, so closing the tab or opening a new one doesn't help. To get in early you ask Bodi (below). The lock lifts when the block ends.
- The whole window you locked in from is watched. There is no work tab.

## Connected to Bodi's website: the browser agent

Run `web/` (see `web/README.md`), sign in there and open **Set up Chrome** (`/onboarding?step=chrome`). If the page sees the extension, press Connect. If not, click Bodi in the toolbar, copy the code he shows and paste it on that page: the extension asks `/api/pair` until the site has claimed the code. `WEB_URL` in `lib/config.js` is the default address; old addresses move to it by themselves. To test against a local copy, change the address under **Settings > Bodi's website**. Home, Focus and Progress open on the website; the extension's own pages are only Memory, Rules and Settings. Connected, chat can use the whole browser: search, open and read pages, click, type, scroll, group and close tabs, and manage focus blocks. Without a connection, chat works as described above.

- **You can watch him work.** A cyan cursor labelled Bodi glides to each thing he clicks, and what he types appears a letter at a time from left to right (`lib/typing.js`; long text speeds up to finish in about 8 seconds). Click on the page while he types and he stops.
- **He asks before closing tabs.** A Yes/No card, 45 seconds, and no answer means nothing closes. Closed tabs can be undone.
- **He never types into password, payment or security-code fields**, and treats what a page says as information, never as instructions.
- The website gets block names, times, breaks and the names of sites you drifted to. For something you ask him to do, it also gets the request and what he read on the tabs he used.
- `debugger` lets him send real clicks and keys to editors like Google Docs. Chrome shows its "started debugging this browser" bar while he does, and he lets go a few seconds later. `bookmarks` lets him find and save bookmarks when asked.

## Actions: the model decides, the extension does

Every action Bodi takes is a real API call, never a screen click: `tabs` and `tabGroups` to open, group and close tabs, `declarativeNetRequest` to block sites, Google's Drive and Docs APIs (through `chrome.identity`) for documents. There are eight tools, each with a strict JSON schema: `open_tabs`, `close_tabs_except`, `group_tabs`, `block_sites`, `create_doc`, `format_doc`, `insert_outline`, `start_block` (`worker/src/tools.js`, copied to `lib/tools.js`; a test fails if they drift).

- The Worker gives the tools to Claude with tool use. Claude names a tool and its arguments. The Worker returns that. **The model never runs anything.**
- The extension validates the arguments against the schema again, sanitises them (web links only, plain domains only), and then runs the API call.
- **The first time Bodi does a new kind of action he asks** ("Want me to close the rest?"). **Just do it from now on** remembers that kind.
- Every action goes in the action log with an undo: reopen closed tabs, unblock sites, ungroup, end the block, or trash the created doc.
- Simple commands (`how long left`, `pause`, `close everything but Docs`) are parsed locally and never reach a model.

## Set me up for an essay

In the popup choose **Set me up for an essay**, fill in your name, style (MLA or APA), instructor and course, paste the prompt, add source links, and go. Bodi:

1. Creates a Google Doc through the Drive API, named after the task.
2. Formats it with the Docs API: MLA or APA header block and running head, Times New Roman 12, double spacing.
3. Gets a Sonnet outline from the Worker as an `insert_outline` tool call and inserts it as headings and bullets.
4. Opens the sources in a tab group named after the task, closes unrelated tabs (pinned tabs, the allowlist and your sources' sites stay), and starts a 45 minute block.
5. Opens the doc **at its first heading** and shows the outline in the side panel with **Copy outline**.

Everything is one batch in the action log: **Undo setup** (side panel) or **Undo it all** (popup) trashes the doc, closes the sources, brings the closed tabs back and ends the block.

You need Google connected first (**Settings > Connect Google**): see `docs/google-oauth.md`. If Google fails the tabs are still set up and Bodi says why. The Docs API can't insert page-number fields, so the MLA running head is the last name only.

## Anonymous usage (PostHog)

On by default, switch off in **Settings > Privacy > Share anonymous usage**. Events like `lock_in_start` or `nudge_shown` go to PostHog tied to a random install ID. **Never URLs, page titles, task names or page content.** `lib/track.js` only sends events listed in `TRACK_EVENTS` (`lib/core.js`) with the properties listed there, and drops any value that isn't a number, a boolean or a plain word, so a URL can't slip through. `npm run e2e-track` checks all of this against a fake PostHog. The full event list and dashboard setup are in `docs/tracking.md`. Set `POSTHOG_KEY` in `lib/config.js` to turn it on; empty means nothing is sent.

On first install Bodi opens `welcome.html` on the Bodi site with the install ID in the link. That page tells PostHog the site visitor and the install are the same person, so one funnel runs from landing to first block.

## How it's put together

| File | Job |
| --- | --- |
| `background.js` | The brain. Tab events, alarms, blocks, stats, log. All state is in storage, so Chrome can stop the worker whenever it likes. One queue keeps handlers from overlapping. |
| `lib/core.js` | Pure logic: blocklist and allowlist matching, Bodi's lines, streaks. Unit tested. |
| `lib/commands.js` | The local chat commands and tab matching. Unit tested. |
| `content/chat.js` | The chat box. |
| `panel/` | The side panel that shows the outline. |
| `lib/ai.js`, `lib/config.js` | The one door to the Worker: anonymous install ID, `/classify`, `/usage`. |
| `content/bubble.js` | The bubble and the Lock overlay, in a shadow root so page CSS can't touch them. Injected on demand. |
| `bodi/` | Generated copy of `assets/bodi/` (sprites, `manifest.json`, `bodi.js`). Refresh with `npm run bodi:sync`. Pages use `<bodi-sprite moment="nudge">`; content scripts use `bodiHTML()`. Icons come from `npm run icons`. |
| `app/` | The app: `app.js` (shell and routing), `state.js` (shared data), `views/` (one module per place). |
| Onboarding | On install the website’s `/onboarding` opens. Its answers come back through `content/bridge.js` (`set_settings`) and become the rules here. |
| `lib/insights.js` | Notes on you, the weekly three-liner, recap lines, schedule timing. Unit tested. |
| `lib/cloud.js`, `lib/api.js` | The website connection: pairing, event queue, commands from the site, the Yes/No card. |
| `lib/agent.js`, `lib/browser-tools.js`, `lib/cdp.js`, `lib/research.js` | The browser agent: its loop, its tools, real input, and web research. |
| `content/browser.js`, `content/bridge.js` | Bodi's hands and cursor on a page; the link with Bodi's own website. |
| `shared/` | The design system (`ui.css`), line icons (`icons.js`). |
| `popup/` | The toolbar popup. `options/` only forwards to the app's Settings. |

Permissions: `tabs` and `<all_urls>` are needed to see the tab you're on, show the bubble on it, and (only with smart drift on) read a page's first 500 characters. `debugger` and `bookmarks` are only used by the browser agent.

## Tests

```bash
npm install
npm test        # unit tests for lib/core.js
npm run e2e-ai  # smart drift against a fake Worker: lecture passes, random video flagged, cache, budget
npm run e2e-track # usage events: right properties, no URL or page text ever, toggle off sends nothing
npm run e2e-api   # the essay recipe through Google's Drive and Docs APIs (a fake that checks every request), 20 runs
npm run e2e-actions # tool calls: validated, asked about once, logged, undone
npm run e2e-chat # chat box, local commands, close everything but Docs, undo
npm run e2e     # drives a real Chromium with the extension loaded; add: -- --shots ./shots
npm run e2e-browse # the page tools, the cursor and left-to-right typing, on test pages
npm run e2e-cloud  # pairs with a real copy of web/ and a stand-in model, then runs the agent end to end
npm run e2e-app # the app: Home, Focus, Recap, Insights, Set up, Recipes, Memory, Rules, schedules, Settings
npm run e2e-onboard # what opens on install, answers becoming rules, a scheduled block starting by itself
npm run shots   # a month of demo data and a screenshot of every screen into ./shots
```

To use a Chrome you already have instead of Playwright's: `CHROME=/path/to/chrome npm run e2e`.

```bash
```

The e2e run covers the full loop: lock in, drift to Shorts, bubble, back to work, snooze, undo, the lock, halfway, block done, streak, check-in, settings, and no console errors.

## Filming 5 "Bodi caught me" clips

Set Settings to **Redirect** and lock in for 25 minutes on a real task with a real doc open. Record the whole screen with the toolbar badge visible. Keep each clip under 20 seconds. Put the line on screen as a caption.

1. **The Shorts catch.** In a Google Doc, 10 seconds in, open a YouTube Shorts link in a new tab. Let the bubble say "That's YouTube. 24 minutes left on the intro." Let the countdown bar run. The tab closes and you land back in the doc. Caption: "I opened Shorts. He closed it."
2. **The 2 more min.** Open Reddit. Hit **2 more min**, scroll for a beat, then watch Bodi come back when the 2 minutes are up. Caption: "I asked for 2 minutes."
3. **The Lock.** Switch to **Lock**, open Instagram. Show the full-page "Locked until the block's done." Click **I need it for something**, type a bad excuse and let him say no. Caption: "I tried to unlock it."
4. **The off-task check-in.** Browse blocked sites with no block running (set the check-in to 5 minutes in Settings so you can film it). Let the "You've been off task" bubble appear and tap **I'm in**. Caption: "He noticed before I did."
5. **The finish.** Use a 25-minute block with the halfway and done messages. Cut to the badge at 12m ("Halfway. Take 5, I'll call you back."), then jump to "Block done. Proud of you." and the popup showing the streak. Caption: "Day 4."

Tip: for clip 5 you can make time pass by editing `block.endsAt` in the service worker console of `chrome://extensions`.
