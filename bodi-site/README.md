# Bodi landing page — deploy guide

Two static pages (`index.html`, `waitlist.html`) plus a free Google Sheet as the backend for users, the leaderboard and plan demand. No server.

## Files

| File | What it is |
| --- | --- |
| `index.html` | Landing page, pricing (with £/$ toggle) and the 5-step signup funnel |
| `waitlist.html` | Waitlist leaderboard: join, get an invite link, see your rank and the top 10 |
| `apps-script.gs` | Backend: `Users`, `Events` and `Clicks` tabs, plus rank and leaderboard lookups |
| `og.png` | Link preview image for Reddit, X, iMessage and Discord |

## 1. Create the waitlist sheet (5 min)

1. Create a new Google Sheet and name it `Bodi waitlist`.
2. Go to **Extensions → Apps Script**, delete the sample code, and paste in all of `apps-script.gs`. Save.
3. Click **Deploy → New deployment**, set the type to **Web app**, and set:
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Click **Deploy**, approve the permissions prompt, and copy the **Web app URL** (it ends in `/exec`).
5. Paste that URL into a new browser tab. You should see `Bodi waitlist is live`.

## 2. Connect the page (1 min)

Open `index.html`, search for `CONFIG`, and paste the URL:

```js
const CONFIG={ENDPOINT:'https://script.google.com/macros/s/XXXX/exec', GBP_USD:1.27};
```

Then run `python3 src/build.py`. It copies `ENDPOINT` into both `index.html` and `waitlist.html`.

## 2b. Demand tracking and the leaderboard

- **Clicks tab:** every pricing button click (Free, Founding, Pro, Lifetime) is logged with no email needed. Count rows by `plan` to compare demand, e.g. how many people clicked Lifetime. Nobody is charged for anything.
- **Leaderboard:** `waitlist.html` ranks everyone by friends invited (ties go to whoever joined first). The board shows the top 10 by **first name only**; people who left the name blank show as "Someone". Emails are never returned.

## 2c. Rate limiting

`apps-script.gs` limits signups per email, per browser, and overall per minute (`LIMITS` at the top of the file).

Apps Script can't see visitors' IP addresses. For per-IP limits, put `cloudflare-worker.js` in front of it (free Cloudflare account, about 10 minutes, steps at the top of the file). Then set `WORKER_KEY` in Script properties and point `CONFIG.ENDPOINT` at the Worker URL. Once `WORKER_KEY` is set, the script rejects requests that skip the Worker.

## 2d. Spots left, pilot list and privacy

- **Spots left.** The pricing cards show "X of 500 left" (Founding) and "X of 200 left" (Lifetime) from `?action=counts`, which counts people who picked each plan. If the request fails, the labels stay hidden. No number is ever made up. Caps live in `CAPS` in `apps-script.gs` and in `src/main.js`.
- **Pilot list.** The last survey question ("Want to test Bodi with a real person first?") is saved as `pilot = yes`. To export the yes answers as CSV: in Apps Script go to **Project Settings → Script properties**, add `ADMIN_TOKEN` with a long random value, redeploy, then open `https://script.google.com/macros/s/XXXX/exec?action=pilot&token=YOUR_TOKEN`. Without `ADMIN_TOKEN` the export stays locked, and 10 wrong guesses lock it for 10 minutes.
- **Old sheets.** After you redeploy, the first signup adds the new `pilot` column to the end of your existing `Users` and `Events` header rows. Nothing is lost.
- **Privacy page.** `privacy.html` is built from `src/privacy.html`. Put your real name and email in `OWNER_NAME` and `CONTACT_EMAIL` at the top of `src/build.py`, then rebuild. Have someone check it before you launch.
- **Analytics.** See `docs/analytics.md`.

## 3. Deploy (5 min)

**Option A: Vercel (recommended, free).** Gives you page-view analytics.

```bash
npx vercel deploy bodi-site --prod
```

Then in the Vercel dashboard go to your project → **Analytics** → **Enable**. The page already includes the analytics script.

**Option B: Netlify Drop.** Go to app.netlify.com/drop and drag the `bodi-site` folder onto it. You'll get a URL straight away. The Vercel analytics line does nothing there, which is harmless.

Optional: connect a domain like `bodi.app` or `getbodi.com` in your host's settings.

## 4. Test it

1. Open your live URL and go through the funnel with your own email.
2. Check the sheet. `Events` should have 2 rows (`stage = email`, then `stage = complete`) and `Users` one row for your email.
3. Open `waitlist.html` on the same browser. It should show your rank on the leaderboard.
4. Delete your test rows.

## 5. Track where people come from

Add UTM tags to every link you post, so the sheet shows which channel works:

```
https://your-site.com/?utm_source=reddit&utm_campaign=r-adhd
https://your-site.com/?utm_source=tiktok&utm_campaign=video-1
```

Each person also gets a personal invite link (`?ref=abc123`). When someone joins through it, the `ref` column shows who referred them.

## Reading the results

| Metric | How to get it | Good signal |
| --- | --- | --- |
| Visit → email | email rows ÷ page views (Vercel Analytics) | 5%+ |
| Email → finished survey | complete rows ÷ email rows | 60%+ |
| Picked paid | `Users` rows with plan = founding, pro or lifetime | 20%+ of signups |
| Plan demand | `Clicks` rows per plan | Compare Lifetime vs Founding vs Pro |
| Channel | count rows by `utm_source` | Shows where to double down |

## Before you post publicly

- **Privacy:** you're collecting emails. Add a simple privacy policy page (a free generator is fine) and link it in the footer. If you'll have EU visitors, GDPR applies.
- **Honest fake door:** the page says the product is in early access and charges nothing until launch. Keep it that way, and email everyone when the pilot opens.
- **Name:** Beachbody owns the BODi trademark in fitness. Run a USPTO search in classes 9 and 42 before you spend on a domain or ads.

## Editing the page

Don't edit `index.html` directly. The page is built from `../src/`:

- `body.html`: all page text and layout
- `waitlist.html` + `waitlist.js`: the leaderboard page
- `main.js`: demos and the waitlist funnel
- `style.css` + `extra.css`: styles

After editing, run `python3 src/build.py` from the project folder. It rebuilds `bodi-site/index.html` (keeping your `ENDPOINT`) and the Claude preview `bodi.html`.

If you already deployed `apps-script.gs`, paste the new version into Apps Script and deploy it again (**Deploy → Manage deployments → Edit → New version**). This version adds the `Users` and `Clicks` tabs. Old rows on your first sheet stay where they are; new signups go to the new tabs.
