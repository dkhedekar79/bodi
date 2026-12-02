# What Bodi can do today, and what's left

Checked against the Product Overview (29 Nov 2026).

## Built and tested (against fakes)

**Focus time**
- Lock-in timer: 25, 45 or 90 minutes, badge shows minutes left, pause and resume, halfway break ("Take 5, I'll call you back"), "Block done. Proud of you.", day streak.
- Watches the **whole window** you lock in from. No work tab.
- Intervention ladder, your choice: Nudge (bubble), Redirect (closes the tab, takes you back to the tab you were last on), Lock (blocks until the block ends, 60 second cooldown to let yourself in). "2 more min" snooze once per block.
- Off-task check-in outside a block ("You've been off task for 25 minutes. Quick 20-minute block?").
- Smart drift: local rules first (blocklist, allowlist); only unknown pages go to the AI, once per page, with an "It's for the task" button. Off by default.
- Time tracking: time per site (site names only, on your device, nothing counted while idle), time on this tab, top sites today, locked-in and off-task minutes, streak. Stats on hover and in the popup.
- Action log with undo for every tab Bodi closed or blocked.

**Gets work ready**
- Essay recipe: makes a Google Doc through the Drive and Docs APIs named after the task, MLA or APA header, Times New Roman 12, double spacing, inserts an outline, opens the sources in a tab group, closes unrelated tabs, starts a block, opens the doc at its first heading, one-click undo.
- Actions are API calls (tabs, tab groups, declarativeNetRequest, Google Drive and Docs), chosen by the model as strict tool calls and validated by the extension. First time of each kind, Bodi asks; "just do it from now on" remembers it.

**Chat (Alt+Space)**
- Knows your task, time left, page title and (if allowed) where your time went today. At most 3 sentences. Tutor-style "check my thesis" uses the larger model.
- Commands with no AI: how long left, pause, resume, close everything but Docs, undo. The model can also ask to open tabs, group tabs, block sites or start a block, always with your yes.

**Behind it**
- Groq-powered Worker on Cloudflare with per-install budgets, a daily dollar cap, token and cost logging per user.
- PostHog events on the site and in the extension (never URLs or page text), with an off switch.
- Landing page, waitlist leaderboard, pilot opt-in, privacy page, counters, Google Sheet backend.

## Left to build (from the overview)

| Area | What's missing |
|---|---|
| Daily plan | Morning plan from calendar and deadlines, friendly reminders through the day ("Yo. Essay in 2. Want me to set you up?"). Needs Google Calendar (read-only), Canvas, Todoist, Notion. |
| Recipes | Problem set (assignment, textbook PDF at the right page, scratch doc), deep work (repo, Figma, brief), pinning the prompt and rubric into the doc, learned recipes ("save as one-tap recipe?"). |
| Flex and scheduled Lock-in | Flex mode (no deadline, background help) and blocks that start on a schedule or deadline. |
| The learning loop | Bodi's notes page (editable memory), realistic block lengths, your sharp and dead hours, when you usually drift (check in just before), your traps ("Reddit after 9 PM") turned into a one-tap rule, which nudge works best on you, skipped days. The data is already being logged; the learning isn't built. |
| Recaps | End-of-block recap, weekly three-liner, shareable streak and recap cards, a full stats dashboard page. |
| Stakes | Tell a friend, pay up (card, charity), lose an app for a day, streak on the line, earn it back, grace passes, off until week two. Needs payments and a messaging channel. |
| Chat extras | Voice, "summarize this PDF", "find three sources", chat that knows your schedule and history. |
| Screen awareness | Window-scoped screen capture, a vision model for hard drift calls, the on-screen companion with glowing eyes, per-app time tracking outside the browser. Needs the desktop app (macOS first, then Windows). A Chrome extension can't see other apps. |
| Extension polish | Onboarding screens, a visible "Bodi is watching" indicator, one-tap pause hotkey, export and wipe memory, Chrome Web Store listing. |
| Business | Payments and subscriptions (the site is still a fake door), coach seat, mobile companion. |
| Quality | Everything AI is untested against real Groq. The essay recipe is untested against real Google. Both need a manual run. |
