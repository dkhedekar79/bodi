# Midnight Alpine

How the Bodi web app looks and behaves. It covers everything under `web/app`. The landing page (`web/public/*.html`) is separate and isn't styled by this.

The feeling: a quiet mountain cabin at night. Calm, clear, warm, quietly confident. Nobody is judged, rushed or made to feel behind.

Run `npm run dev` and open `/ui-kit` to see every part. That page returns "not found" in production.

## Where things live

| What | File |
|---|---|
| Colours, sizes, shadows, durations | `app/tokens.css` |
| Base type | `app/globals.css` |
| Shared parts | `app/ui/index.tsx`, `app/ui/ui.css` |
| The landscape | `app/alpine/` and `public/alpine/` |
| The painted valley and lanterns | `app/scenery.tsx`, `app/scenery.css`, `public/scenes/` |
| Menu, phone bar, page skeletons | `app/app-shell.tsx` |
| Page layouts | `app/app.css`, then one small file per area |

## Rules

- **Colour.** Navy does nearly all the work. Cyan (`--brand-primary`) marks the main action, the current place and data. Warm is for Bodi's light and gentle notices. No cyan headings, no purple, no glow.
- **One main button per area.** Everything else is secondary or ghost.
- **Surfaces.** Put content on the page first. Use a surface only when things need holding together, and never put one inside another. Frosted glass is for the menu, the phone bar and controls on a painting.
- **Type.** The Apple system font everywhere (`--font-ui`; other computers show their own system font). Headings (`--font-head`) are the same font at weight 600. No web fonts. At most three prominent sizes in a group. Numbers that change use tabular figures. Fields are at least 16px on phones, or iOS zooms in.
- **Space.** Multiples of 4px, `--s1` to `--s24`.
- **Edges you can use.** Fields and checkboxes use `--border-control`, which reaches 3:1. The fainter borders are decoration.
- **Touch.** 44px on touch screens.
- **Motion.** Use the `--t-*` and `--ease*` tokens. Nothing loops except a spinner, the typing dots, the slow clouds and the lanterns. All of it stops for reduced motion.
- **Words.** British English, short, no exclamation marks. Say what happened and what to do: "That didn't save. Let's try again."
- **Undo beats "are you sure?".** Use a toast with Undo when a change can be taken back, and a dialog only when it can't.
- **Icons.** Lucide, stroke 1.7. An icon alone always goes in `IconButton`, which gives it a name and a tooltip.

## The landscape

`AlpineEnvironment` is one fixed set of layers behind every page: sky, stars, far range, haze, clouds, near ridge, then three that protect the words (`veil`, `side`, `centre`). Each has its own strength, set per scene in `alpine.css`. The scene comes from the address. Phones get their own crop.

"Keep the background still" in Settings stops the clouds.

## Home, Focus and Planner

These pages are places, not panels. They show the painted valley at full strength (`app/scenery.tsx`) and share one idea: **a task is a paper lantern**. Only what is worth locking in for gets one (`lib/worth-focus.ts`): calendar events Bodi or the person calls focused work, and tasks whose words don't say errand, meeting, break or outing. Everything else is a small dot in the planner and isn't on Home. No cards, no grid of widgets.

**Home** is one screen that never needs scrolling on a computer. In the middle is a prompt box (`app/start-form.tsx`): say what you're working on, drag how long, press the main button. It starts empty, with an idea in the placeholder. The corner has your week and your group in one line each, and what is worth locking in for today floats on the lake at the bottom: lit lanterns have a time, pale ones don't yet, blue ones are the calendar's. Press any of them, the calendar's too, and its name goes in the box and its length on the slider; tick one and it rises into the sky. Between the box and the lake is one strip as wide as the box (`app/dashboard/pulse.tsx`): where today's time went, asked of the extension and never sent to the server, and five weeks of focus as a grid (`app/focus-grid.tsx`, twelve weeks on Progress). Keep clear air above and below it. The box starts at about a third of the way down, never lower. New things don't get a new section here: they fit into this screen or go on their own page. The painting follows the clock: dawn until 4 PM, dusk until 8 PM, then night.

**The planner** is the third page in the valley, also one screen on a computer (`app/planner`). Days along the top, the same box with a time and a deadline, then two panels: the day as lanterns on a string with the free gaps between them, and everything with no time yet beside it. Suggestions appear in place on the string before anything is saved. A gap can be pressed or dropped on; anything you can drag can also be done by pressing the task. The walkthrough (`tour.tsx`) opens by itself once per person per browser and must be kept true: when a planner feature changes, change its step.

**The reading pages** (Progress, Groups, Weekly review, Settings, feedback; `app/pages.css`) have the same valley standing still behind them (`Backdrop`), darkened enough to read on. The heading sits straight on the painting and says the thing itself, like "5 h 40 min this week". Numbers that compare are lanterns rising by value (`app/risers.tsx`): your week on Progress, scores in a group. Everything else goes on one or two `.sheet`s of dark glass, split into columns inside, never a grid of cards. Settings is one sheet with five tabs; a link can name a tab or something in it (`/account#agents`).

**Onboarding** (`app/onboarding`) is one question per screen in the valley, and the night turns to dawn as you go through it. Nothing on it is decoration: what you answer sets up the extension (`app/setup-answers.ts`). The extension opens this page when it is installed and has no welcome of its own. Log in, sign up and the invite page share its frame.

**The block page** (`extension/blocked`) is what shows instead of a site Bodi keeps shut: the dusk valley, Bodi, one line, two buttons. Asking to get in opens one box with one sentence on how it works; Bodi speaks as "I" there. Don't add more fields.

**The extension** wears the same clothes: the popup is Home made small (`extension/popup`), its other pages sit on the same painting, and its colours live in `extension/shared/ui.css`. Before it is connected the popup shows a code and nothing else.

**Focus** is the length of the block made visible. Before you start, drag the lantern along the arc to set the length (it is a real slider underneath). Once running, it crosses the sky by itself while night fades into morning. Pink dots mark where you drifted. A break is dusk; finishing is full sunrise.

The number can be typed over too (`MinutesInput`), 1 to 90, wherever a length is chosen. **Stopwatch** is the other way to keep time: it counts up, the lantern slows but never lands, and ending it is finishing it. It stops by itself after four hours (`lib/stopwatch.ts`).

- Words on a painting sit on a shade layer. Check contrast against the actual pixels, at all three times of day.
- Warm (`#FFE3B3`) means lantern light: the chosen length, finished things, today. Cyan is still the one main button.
- Lanterns bob a little. That stops with reduced motion and with "Keep the background still".

**Things from other agents** wait in one glass tray above the planner's day, never on Home, with one answer each: Add, or No thanks. A warm dot on Planner in the menu says something is waiting. They never open a dialog or a notification.

**Pro** is sold in Settings > Plan and nowhere else. Where something needs Pro, one warm line says so in place of it (`ProNote`). No banners, locks or countdowns.

## Corners

Everything is round. Buttons, one-line fields, selects and segmented controls are full pills (`--radius-full`), icon buttons are circles, panels use `--radius-lg` or larger. The smallest corner on anything you press is a pill, never a squared-off box. The landing page follows the same rule in `src/home.css`.

## Bodi

Official artwork only, never redrawn. There is one Bodi on a page. On Home and Focus he sits on the near shore with his laptop (`bodi-working.webp`, the official scene with its background removed); on Home he says so when he has noticed something. Elsewhere he is small in the corner, and on phones at the top of the page. Don't put him in a circle or a card, or add him to parts.

## Parts

| Part | Use it for |
|---|---|
| `Button`, `ButtonLink` | Actions and links that act like one. `busy` shows a spinner and blocks a second press |
| `IconButton` | An icon on its own |
| `Field` | A label that stays, with a hint or an error |
| `Checkbox` | `round` for tasks, square for agreeing |
| `SwitchRow` | A setting that applies straight away |
| `Segmented` | Two to four short choices |
| `Menu` | Less common actions |
| `Dialog` | Things that can't be undone. A sheet on phones. Never open one from another |
| `toast()` | A short confirmation, with Undo where possible |
| `PageHeader` | The top of a page |
| `.tabs` in `pages.css` | Settings only |
| `Skeleton`, `PageSkeleton` | Loading, in the shape of what's coming |
| `EmptyState`, `ErrorState` | Nothing yet, or something failed |
| `ProgressBar`, `ChatComposer` | As named |

Not built, because nothing in Bodi uses them yet: radio group, date picker (the browser's own is used), popover, drawer, breadcrumbs, pagination.
