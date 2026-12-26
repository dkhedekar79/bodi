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
| Sidebar, phone bar, page skeletons | `app/app-shell.tsx` |
| Page layouts | `app/app.css`, then one small file per area |

## Rules

- **Colour.** Navy does nearly all the work. Cyan (`--brand-primary`) marks the main action, the current place and data. Warm is for Bodi's light and gentle notices. No cyan headings, no purple, no glow.
- **One main button per area.** Everything else is secondary or ghost.
- **Surfaces.** Put content on the page first. Use a surface only when things need holding together, and never put one inside another. Frosted glass is for the sidebar and phone bar only.
- **Type.** Geist. At most three prominent sizes in a group. Numbers that change use tabular figures. Fields are at least 16px on phones, or iOS zooms in.
- **Space.** Multiples of 4px, `--s1` to `--s24`.
- **Edges you can use.** Fields and checkboxes use `--border-control`, which reaches 3:1. The fainter borders are decoration.
- **Touch.** 44px on touch screens.
- **Motion.** Use the `--t-*` and `--ease*` tokens. Nothing loops except a spinner, the typing dots and the slow clouds. All of it stops for reduced motion.
- **Words.** British English, short, no exclamation marks. Say what happened and what to do: "That didn't save. Let's try again."
- **Undo beats "are you sure?".** Use a toast with Undo when a change can be taken back, and a dialog only when it can't.
- **Icons.** Lucide, stroke 1.7. An icon alone always goes in `IconButton`, which gives it a name and a tooltip.

## The landscape

`AlpineEnvironment` is one fixed set of layers behind every page: sky, stars, far range, haze, clouds, near ridge, then three that protect the words (`veil`, `side`, `centre`). Each has its own strength, set per scene in `alpine.css`. The scene comes from the address. A page can ask for another with `useScene("break")`. Phones get their own crop.

"Keep the background still" in Settings stops the clouds.

## Home

Home answers three questions in this order: what now, what else today, how is it going. The start box is the one main thing on the page. `lib/home.ts` picks what goes in it, so the main button is ready to press on arrival; typing replaces it. On a laptop the week and the group sit in a second column; below 1120px everything is one column in the same order. The week and the start box are surfaces, the rest sits on the page. A section with nothing true to say isn't shown.

## Bodi

Official artwork only, never redrawn. There is one Bodi on a page. On Focus he sits in the snow with his laptop (`bodi-working.webp`, the official scene with its background removed). On Home he sits on the top edge of the week, with the same picture. Elsewhere he is small in the corner, and on phones at the top of the page. Don't put him in a circle or a card, or add him to parts.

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
| `Skeleton`, `PageSkeleton` | Loading, in the shape of what's coming |
| `EmptyState`, `ErrorState` | Nothing yet, or something failed |
| `ProgressBar`, `FocusTimer`, `ChatComposer` | As named |

Not built, because nothing in Bodi uses them yet: tabs, radio group, date picker (the browser's own is used), popover, drawer, breadcrumbs, pagination.
