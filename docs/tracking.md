# Tracking: what we measure

PostHog (free tier), **one project for the site and the extension**, so one person can be followed from landing to waitlist to install to first block. No cookies, no consent banner. The Google Sheet logging (`Users`, `Events`, `Clicks`) keeps working alongside it.

**This file is the single source of truth.** The extension enforces it in code: `TRACK_EVENTS` in `extension/lib/core.js` lists every event and the only properties each may carry. Anything else is dropped before it leaves the browser. Change the list there and here together.

## How a person is followed

| Where | `distinct_id` | Notes |
|---|---|---|
| Site | The random invite code stored in the visitor's browser (`bodi-code`) | Same code as their `?ref=` invite link |
| Extension | A random install UUID made on install | Never the browser's profile, email or account |
| Link | On install the extension opens `welcome.html?x=<install id>`. That page sends one `$create_alias` event joining the two IDs, plus `install_landing`. | Works only if the person installs in the same browser they visited the site in |

If someone installs from the Chrome Web Store without ever visiting the site, they just start as an extension-only person. That's fine.

## Properties on every event

| Where | Always sent |
|---|---|
| Site | `utm_source`, `utm_campaign`, `ref`, `device` (mobile, tablet, desktop), `page` (index, waitlist, welcome), `$lib: bodi-site` |
| Extension | `$lib: bodi-extension`, `ext_version`, and `$geoip_disable: true` |

## Site events

| Event | When | Extra properties |
|---|---|---|
| `page_view` | Page load | |
| `ref_landing` | Arrived through someone's invite link | `ref_code` |
| `section_view` | A section is 35% visible, once per page load | `section`: hero, features, how, pricing, faq, cta |
| `scroll_depth` | First time the visitor passes 25, 50, 75, 100% | `percent` |
| `cta_click` | Any join button or nav link | `location`: nav, hero, pricing, closing, other. `label`: button text |
| `currency_toggle` | £ / $ switch (not on the site since 28 Dec 2026: the currency follows the browser) | `currency` |
| `plan_click` | A plan button (free, founding, lifetime) | `plan`, `location` |
| `faq_open` | An FAQ opened (not on the site since 28 Dec 2026: answers are always open) | `question` |
| `survey_step` | Each step of the signup answered | `step` (1 is the email step), `question`, `answer`. **ADHD answer is sent as `(not tracked)`. Email and name are never sent.** |
| `waitlist_join` | Email saved | `via`: funnel or waitlist_page. `plan` (funnel) or `existing` (waitlist page) |
| `survey_abandon` | Signup closed before the end | `last_step`, `plan` |
| `signup_complete` | Last survey step done | `plan`, `pilot` |
| `share_click` | A share button on the waitlist page | `channel`: copy, post, whatsapp, native |
| `install_landing` | Welcome page opened by the extension | |

Nothing is sent if the browser has Do Not Track or Global Privacy Control on.

## Extension events

Anonymous install ID only. **Never browsing history, URLs, page titles, task names or page content.** Property values must be a number, a boolean, or a plain word (letters, digits, spaces, `_` and `-`, up to 40 characters; dots, slashes and colons are rejected, so a URL can't get through).

| Event | When | Properties |
|---|---|---|
| `install` | First install | |
| `onboarding_step` | A step of the in-extension onboarding was finished | `step`, `name` |
| `google_connected` | The user connected Google in Settings | |
| `lock_in_start` | A block starts | `length` (minutes) |
| `block_complete` | A block finishes | `length`, `minutes_off` (time on off-task pages in this block) |
| `block_abandon` | A block is ended early | `minutes_done`, `length` |
| `drift_detected` | Bodi flags a page | `source`: local or ai. `category`: video, social, news, other. **Never the URL.** |
| `nudge_shown` | A bubble or lock appears | `kind`: drift or lock. `mode`: nudge, redirect, lock |
| `nudge_action` | What the user did | `action`: back, snooze, ontask, ignore. `seconds` on screen |
| `redirect` | Redirect closed the tab by itself | `seconds` |
| `lock` | The Lock overlay appeared | |
| `unlock_early` | "Let me in" cooldown finished | |
| `action_run` | An action ran | `tool` (open_tabs, close_tabs_except, group_tabs, block_sites, create_doc, insert_outline, start_block), `success` |
| `undo` | The user undid something | `action`: close_tabs, unblock, or the tool name of the action undone |
| `setup_run` | Essay setup ran | `recipe`, `success`, `error` |
| `chat_open` | The chat box opened | |
| `chat_sent` | A chat message was sent | `local` (handled without AI), `deep`, `command` (time, pause, resume, close_but, undo) |
| `scheduled_start` | A scheduled block started by itself | `length` |
| `recap_view` | The end-of-block recap was opened | `completed` |
| `share_card` | A streak card was downloaded | |
| `memory_edit` | A note on the Memory page was added, edited or deleted | `action` (add, edit, delete, hide) |
| `ai_call` | The Worker answered | `endpoint`, `model`, `input_tokens`, `output_tokens`, `cost_usd` |

Switch off in the extension: **Settings > Privacy > Share anonymous usage** (on by default). Off means nothing is sent.

## Set it up (10 minutes)

1. Go to posthog.com and sign up for the free plan. Pick the **EU cloud** (the UK and EU are the likeliest users). Create a project called "Bodi".
2. Open **Project settings** and turn on **Discard client IP data** (under IP data capture / "Anonymize"). Without this PostHog stores visitor IP addresses.
3. In Project settings, turn **off** autocapture, session recording and heatmaps if they're on. We only use the events above.
4. Copy the **Project API key** (starts with `phc_`). It is safe to be public; it can only write events.
5. Site: open `src/build.py` and set `POSTHOG_KEY = 'phc_...'`. If you chose the US cloud, set `POSTHOG_HOST = 'https://us.i.posthog.com'`. Run `python3 src/build.py`, commit, push.
6. Extension: open `extension/lib/config.js` and set `POSTHOG_KEY`, and `POSTHOG_HOST` for the US cloud. Reload the extension.
7. Visit the site, join with a test email, install the extension, start a block and open one blocked site. In PostHog **Activity > Live events** you should see `page_view`, `plan_click`, `survey_step`, `signup_complete`, `install`, `lock_in_start`, `drift_detected` within seconds.
8. Check that no extension event has a URL: open any `drift_detected` event and confirm the properties are only `source`, `category`, `$lib`, `ext_version`.

## The three dashboards

Create a dashboard called for each, with these insights. All steps are in **Product analytics > New insight**.

### 1. Waitlist funnel

- **Funnel**, steps in order: `page_view` (page = index) > `cta_click` > `survey_step` (step = 1) > `signup_complete` > `share_click`.
- Conversion window 14 days. Breakdown by `utm_source`, then by `device`.
- Add a **Trends** insight: `section_view` by `section` (unique users), to see where people drop off on the page.
- Add a **Trends** insight: `plan_click` by `plan`.
- Add a **Trends** insight: `survey_abandon` by `last_step`.

### 2. Activation funnel

- **Funnel**: `install` > `lock_in_start` > `block_complete`. Window 7 days.
- **Retention** insight: first-time event `lock_in_start`, returning event `lock_in_start`, period Day. Day 2 is the "came back" number.
- **Funnel** from the site to first block: `page_view` (page = index) > `install_landing` > `lock_in_start`. This works through the alias.

### 3. Drift loop

- **Trends**, formula: `drift_detected` (total count) divided by `lock_in_start` (total count). That's drifts per block.
- **Trends**: `nudge_action` broken down by `action` (back, snooze, ontask, ignore), plus `redirect`.
- **Trends**: average of `seconds` on `nudge_action` where `action = back`, and on `redirect`. That's the time until back at work, measured from the nudge appearing.
- **Trends**: `drift_detected` broken down by `source` (local vs ai) and by `category`.
- **Trends**: sum of `cost_usd` on `ai_call`, broken down by `endpoint`, to watch AI spend.

## What was left out on purpose

- Page URLs, page titles, task names and chat text are never sent from the extension.
- The ADHD survey answer is never sent to PostHog.
- Emails are never sent to PostHog. Emails live only in your Google Sheet.
- No session recording, no autocapture, no cross-site tracking.
