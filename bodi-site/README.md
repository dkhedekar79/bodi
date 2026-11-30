# Bodi landing page — deploy guide

Two static pages (`index.html`, `waitlist.html`) plus a free Google Sheet as the backend for users, the waitlist and lifetime pre-orders. No server. Setup takes about 25 minutes.

## Files

| File | What it is |
| --- | --- |
| `index.html` | Landing page, pricing (with £/$ toggle) and the 5-step signup funnel |
| `waitlist.html` | Standalone waitlist page: join, see your place in line and referrals, pre-order lifetime |
| `apps-script.gs` | Backend: `Users`, `Events` and `Preorders` tabs, a status API, and Stripe pre-order sync |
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
const CONFIG={ENDPOINT:'https://script.google.com/macros/s/XXXX/exec', PREORDER_URL:'', GBP_USD:1.27};
```

Then run `python3 src/build.py`. It copies `ENDPOINT` and `PREORDER_URL` into both `index.html` and `waitlist.html`.

## 2b. Lifetime pre-order (£69.99) with Stripe (10 min)

1. In Stripe, create a product **Bodi Lifetime (pre-order)**, one-time price **£69.99 GBP**.
2. Create a **Payment Link** for it. Under *After payment*, choose *Don't show confirmation page* and redirect to `https://your-site.com/waitlist.html?preorder=success`.
3. Paste the link (`https://buy.stripe.com/...`) into `PREORDER_URL` in `index.html`, then rebuild.
4. In Apps Script, go to **Project Settings → Script properties** and add:
   - `STRIPE_SECRET_KEY`: a restricted key with read access to Checkout Sessions
   - `STRIPE_PAYMENT_LINK`: the link's id (`plink_...`, from the Payment Link page)
5. In the editor, run `installTriggers` once. Every 10 minutes it pulls paid checkouts into `Preorders` and marks the user `preorder = paid` in `Users` (matched by invite code, then email).

The page sends the buyer's email and invite code to Stripe (`prefilled_email`, `client_reference_id`), so payments match their waitlist row. Paid users jump to the front of the line.

**Currency:** prices are set in GBP. The £/$ toggle shows USD at `GBP_USD` (update it now and then); Stripe still charges £69.99, and the page says so. To charge in local currency, turn on Stripe's Adaptive Pricing.

**Refunds:** the pricing card promises a full refund any time before launch. Change that text in `src/build.py` and `src/body.html` if your policy differs.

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
2. Check the sheet. `Events` should have 2 rows (`stage = email`, then `stage = complete`) and `Users` one row for your email.
3. Open `waitlist.html` on the same browser. It should show your place in line.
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
| Picked paid | `Users` rows with plan = lifetime or pro | 20%+ of signups |
| Pre-orders | rows in `Preorders` ÷ rows in `Users` with plan = lifetime | 30%+ |
| Channel | count rows by `utm_source` | Shows where to double down |

## Before you post publicly

- **Privacy:** you're collecting emails. Add a simple privacy policy page (a free generator is fine) and link it in the footer. If you'll have EU visitors, GDPR applies.
- **Honest fake door:** the page says the product is in early access and charges nothing until launch. Keep it that way, and email everyone when the pilot opens.
- **Name:** Beachbody owns the BODi trademark in fitness. Run a USPTO search in classes 9 and 42 before you spend on a domain or ads.

## Editing the page

Don't edit `index.html` directly. The page is built from `../src/`:

- `body.html`: all page text and layout
- `waitlist.html` + `waitlist.js`: the waitlist page
- `main.js`: demos and the waitlist funnel
- `style.css` + `extra.css`: styles

After editing, run `python3 src/build.py` from the project folder. It rebuilds `bodi-site/index.html` (keeping your `ENDPOINT`) and the Claude preview `bodi.html`.

If you already deployed `apps-script.gs`, paste the new version into Apps Script and deploy it again (**Deploy → Manage deployments → Edit → New version**). This version adds the `Users` and `Preorders` tabs. Old rows on your first sheet stay where they are; new signups go to the new tabs.
