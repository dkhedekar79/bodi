# What Bodi can do today, and what's left

Checked against the Product Overview (29 Nov 2026).

## Built and tested (against fakes)

**Bodi on your screen**
- A floating Bodi on every page. Drag him anywhere; he stays put across pages. Hover for today's numbers to the second (locked in, off task, time on this tab, streak, running block, top sites, today's list). Green dot while he's watching, orange when you're off task.
- He speaks up on his own with nothing due: asks "What do you need to get done by the end of today?" once a day, then checks in on a schedule you choose (never, gently, normally, a lot): "Can we do something more productive?", "Still on the list: econ essay", "What needs to get done?". Never interrupts real work.
- Chat from the card or Ctrl+Command+B (Mac) / Alt+Space.

**Focus**
- Lock-in timer (25/45/90), pause, halfway break, "Block done", streak, off-task check-ins. The whole window is watched: no work tab.
- Nudge, Redirect, Lock. **Redirect goes to the right tab** (scored by task fit, time really worked, recency; never a distraction) and closes every distraction in the window. **Lock blocks at the network level** (declarativeNetRequest) for the whole block, with a 60 second cooldown, and lifts when the block ends.
- Drift decided in layers: blocklist, allowlist, free local title/address check, the AI for unclear pages, an optional small screenshot (max 5 a day) when still unsure. Idle-aware. "It's for the task" override.

**Knowing what you're doing**
- Time per site to the second (site names only, on your device), engaged time (clicks, keys, scrolls as counts only, plus audio), hourly buckets, per-task time, longest focus stretch, drifts, tab switches.

**The app** (redesigned 6 Dec 2026 in the landing page's night style: Onboarding, Home, Focus, Recap, Set up, Insights, Memory, Rules, Settings)
- Onboarding on install, ending in the first block. Full-screen Focus view. A recap after every block. Scheduled blocks that start by themselves. Memory: Bodi's notes on you (best hour, drift hour, trap, finish rate, skip day) with how he knows each, plus your own notes that chat uses. Weekly three-liner and a downloadable streak card.
- Stats: live to the second, 24-hour chart, sites table, kinds of site, tasks, 7/30 day trend, "Bodi's notes on you" (best hour, drift hour, biggest time sink), CSV/JSON export, delete.
- Today: start a block, today's list (added by hand or by Bodi's daily question), where time is going, what Bodi did with undo.
- Rules: mode ladder, redirect-closes-everything, one-tap blocklists (Social, Video, Shopping, News, Games), lists.

**Gets work ready**
- **Set me up for anything**: type a task; the model plans files (Doc, Sheet, Slides), tabs in a group, clutter closed, distractions blocked, a block; you approve once; it runs as one batch with one-click undo.
- Essay recipe: formatted Google Doc (MLA/APA, Times New Roman 12, double spaced) with the outline, sources grouped, opened at the first heading.
- Actions are API calls (tabs, tab groups, declarativeNetRequest, Drive, Docs), model-chosen as strict tool calls, validated again by the extension, asked about the first time of each kind, always undoable.

**Behind it**
- Groq-powered Worker on Cloudflare: classify (text or screenshot), chat, outline, plan; per-install budgets and a dollar cap; cost logging. PostHog events that never include URLs. Landing page, waitlist, pilot opt-in, privacy page.

## Left to build (from the overview)

| Area | What's missing |
|---|---|
| Daily plan | Pulling the day's list from Google Calendar (read-only), Canvas, Todoist and Notion instead of asking you. The daily question and reminders exist; the integrations don't. |
| Recipes | Saving a setup as a one-tap recipe after you do it twice, opening a PDF at the right page, pinning the rubric into the doc. (Problem sets, deep work and the rest are now covered by "Set me up for anything", untested on the real model.) |
| Scheduled Lock-in | Done: weekly schedules. Left: blocks triggered by a deadline. |
| The learning loop | Done: the Memory page (sharp and drift hours, traps with a one-tap block, finish rate and the length that sticks, skip days, your own notes). Left: acting on it automatically (checking in just before your drift hour, booking realistic lengths), and which nudge works best on you. |
| Recaps | Done: end-of-block recap, weekly three-liner, streak card, Insights page. Left: a shareable recap card and a weekly text. |
| Stakes | Tell a friend, pay up (card, charity), lose an app for a day, streak on the line, earn it back, grace passes, off until week two. Needs payments and a messaging channel. |
| Chat extras | Voice, "summarize this PDF", "find three sources", chat that knows your schedule and history. |
| Screen awareness | Per-app time tracking outside the browser, window-scoped capture of other apps, and the companion floating above other apps. Needs the desktop app (macOS first, then Windows). A Chrome extension only sees Chrome. |
| Extension polish | Done: onboarding, export and wipe. Left: one-tap pause hotkey, Chrome Web Store listing. |
| Business | Payments and subscriptions (the site is still a fake door), coach seat, mobile companion. |
| Quality | Everything AI is untested against real Groq. The essay recipe is untested against real Google. Both need a manual run. |
