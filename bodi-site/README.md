# Bodi landing page — deploy guide

A single static page (`index.html`) plus a free Google Sheet as the waitlist backend. No server, no build step. Setup takes about 15 minutes.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole site: landing page + 5-step waitlist funnel |
| `apps-script.gs` | Backend that writes each signup into a Google Sheet |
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
const CONFIG={ENDPOINT:'https://script.google.com/macros/s/XXXX/exec', FOUNDING_SPOTS:500};
```

Until you do this the funnel still works, but nothing is saved. It logs a warning in the browser console instead.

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
2. Check the sheet. There should be 2 rows: `stage = email`, then `stage = complete`.
3. Delete your test rows.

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
| Picked paid | complete rows with plan = founding or pro | 20%+ of signups |
| Channel | count rows by `utm_source` | Shows where to double down |

## Before you post publicly

- **Privacy:** you're collecting emails. Add a simple privacy policy page (a free generator is fine) and link it in the footer. If you'll have EU visitors, GDPR applies.
- **Honest fake door:** the page says the product is in early access and charges nothing until launch. Keep it that way, and email everyone when the pilot opens.
- **Name:** Beachbody owns the BODi trademark in fitness. Run a USPTO search in classes 9 and 42 before you spend on a domain or ads.

## Editing the page

Don't edit `index.html` directly. The page is built from `../src/`:

- `body.html`: all page text and layout
- `main.js`: demos and the waitlist funnel
- `style.css` + `extra.css`: styles

After editing, run `python3 src/build.py` from the project folder. It rebuilds `bodi-site/index.html` (keeping your `ENDPOINT`) and the Claude preview `bodi.html`.

If you already deployed `apps-script.gs`, paste the new version into Apps Script and deploy it again (**Deploy → Manage deployments → Edit → New version**). The funnel now asks "Which part of Bodi do you want most?", and the answers go in a new `want` column.
