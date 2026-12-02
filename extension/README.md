# Bodi, the Chrome extension

Lock-in, drift and redirect. Local only: no accounts, no network calls, no AI yet. Everything lives in `chrome.storage.local`.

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

## How it's put together

| File | Job |
| --- | --- |
| `background.js` | The brain. Tab events, alarms, blocks, stats, log. All state is in storage, so Chrome can stop the worker whenever it likes. One queue keeps handlers from overlapping. |
| `lib/core.js` | Pure logic: blocklist matching, Bodi's lines, streaks. Unit tested. |
| `content/bubble.js` | The bubble and the Lock overlay, in a shadow root so page CSS can't touch them. Injected on demand. |
| `shared/bodi-face.js` | Bodi in SVG, five face states matching `src/bodi3d.js`: watch, setup, nudge, lock, proud. |
| `popup/`, `options/` | The popup and the settings page. |

Permissions: `tabs` and `<all_urls>` are needed to see the tab you're on and show the bubble on it. Nothing is read or sent anywhere.

## Tests

```bash
npm install
npm test        # unit tests for lib/core.js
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
