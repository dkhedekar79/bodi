# Bodi, the Chrome extension

Lock-in, drift and redirect. Everything lives in `chrome.storage.local`. No accounts. The only network call is the optional smart-drift check (below), which is off until you turn it on.

## Load it unpacked

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `extension/` folder.
4. Pin Bodi from the puzzle-piece menu so the badge shows your minutes left.

After you change code, click the refresh arrow on Bodi's card in `chrome://extensions`.

## What it does

- **Lock in.** Popup: task name, work tab (this tab by default), 25, 45 or 90 minutes. The badge shows minutes left. Hover the toolbar icon for today's numbers.
- **Drift.** Open a blocked site during a block and Bodi's bubble shows up bottom-right with a random line. **Ok ok, back** closes the tab and focuses your work tab. **2 more min** snoozes once per block.
- **Intervention ladder** (Settings):
  - **Nudge**: bubble only.
  - **Redirect** (default): bubble, then Bodi closes the tab and takes you back after 5 seconds.
  - **Lock**: full-page block until the block ends. **Let me in** has a 60-second cooldown.
- **Check-ins.** 25 minutes on blocked sites outside a block: "You've been off task for 25 minutes. Quick 20-minute block?"
- **Breaks.** Halfway: "Halfway. Take 5, I'll call you back." (Take 5 pauses drift checks for 5 minutes.) At the end: "Block done. Proud of you."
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

## Set me up for an essay

One recipe, done well. In the popup, hit **Set me up for an essay**, paste the prompt or rubric, add source links (one per line), and go. Bodi:

1. Opens a new Google Doc (`docs.new`) and makes it your work tab.
2. Opens every source in a **tab group named after the task**.
3. Closes tabs that aren't for this, and logs each one so **Bring them all back** (or `undo` in chat) undoes it. Kept: pinned tabs, extension pages, the allowlist (Docs, Canvas, Notion, ...) and any site you gave as a source.
4. Starts a 45 minute block on the Doc (untick to skip).
5. Asks Sonnet for an outline and shows it in the Chrome side panel with **Copy outline**: a working thesis, 3 to 6 sections, which source each point should use, and one first step.

Steps 1 to 4 need no AI and work offline. If the outline can't be made (free plan, out of budget, no Worker), Bodi says so in one line and the rest still happens. Needs `tabGroups` and `sidePanel` permissions. The side panel is opened straight from your click in the popup, which is what Chrome requires.

Test it: `npm run e2e-setup` runs the recipe 20 times with different clutter, sources and failures (results in the Task 5 PR).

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
| `shared/bodi-face.js` | Bodi in SVG, five face states matching `src/bodi3d.js`: watch, setup, nudge, lock, proud. |
| `popup/`, `options/` | The popup and the settings page. |

Permissions: `tabs` and `<all_urls>` are needed to see the tab you're on, show the bubble on it, and (only with smart drift on) read a page's first 500 characters. Nothing leaves the browser unless you turn smart drift on.

## Tests

```bash
npm install
npm test        # unit tests for lib/core.js
npm run e2e-ai  # smart drift against a fake Worker: lecture passes, random video flagged, cache, budget
npm run e2e-track # usage events: right properties, no URL or page text ever, toggle off sends nothing
npm run e2e-setup # the essay recipe, 20 runs
npm run e2e-chat # chat box, local commands, close everything but Docs, undo
npm run e2e     # drives a real Chromium with the extension loaded; add: -- --shots ./shots
```

The e2e run covers the full loop: lock in, drift to Shorts, bubble, back to work, snooze, undo, Lock overlay and cooldown, halfway, block done, streak, check-in, settings, and no console errors.

## Filming 5 "Bodi caught me" clips

Set Settings to **Redirect** and lock in for 25 minutes on a real task with a real doc open. Record the whole screen with the toolbar badge visible. Keep each clip under 20 seconds. Put the line on screen as a caption.

1. **The Shorts catch.** In a Google Doc, 10 seconds in, open a YouTube Shorts link in a new tab. Let the bubble say "That's YouTube. 24 minutes left on the intro." Let the countdown bar run. The tab closes and you land back in the doc. Caption: "I opened Shorts. He closed it."
2. **The 2 more min.** Open Reddit. Hit **2 more min**, scroll for a beat, then watch Bodi come back when the 2 minutes are up. Caption: "I asked for 2 minutes."
3. **The Lock.** Switch to **Lock**, open Instagram. Show the full-page "Locked until the block's done." Click **Let me in** and let the 60-second cooldown tick down to show how annoying it is. Caption: "I tried to unlock it."
4. **The off-task check-in.** Browse blocked sites with no block running (set the check-in to 5 minutes in Settings so you can film it). Let the "You've been off task" bubble appear and tap **I'm in**. Caption: "He noticed before I did."
5. **The finish.** Use a 25-minute block with the halfway and done messages. Cut to the badge at 12m ("Halfway. Take 5, I'll call you back."), then jump to "Block done. Proud of you." and the popup showing the streak. Caption: "Day 4."

Tip: for clip 5 you can make time pass by editing `block.endsAt` in the service worker console of `chrome://extensions`.
