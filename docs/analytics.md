# Analytics: Cloudflare Web Analytics

Free, no cookies, no consent banner. It tells you how many people visit and where they come from. Signups, plans and campaigns are tracked in your Google Sheet (see below).

The site already has a spot for it. Until you add your token, no analytics script is added to any page.

## Turn it on (5 minutes)

1. Make a free Cloudflare account at dash.cloudflare.com if you don't have one.
2. In the sidebar, open **Analytics & Logs**, then **Web Analytics**, then click **Add a site**.
3. Choose **Manual setup** (not "automatic", that needs Cloudflare to proxy the site, and GitHub Pages isn't).
4. For **Hostname**, enter `daiwikkhedekar.me`. Click **Done**.
5. Cloudflare shows a snippet like this. Copy only the long `token` value:
   ```html
   <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "0123456789abcdef..."}'></script>
   ```
6. Open `src/build.py` and replace the placeholder:
   ```python
   CF_ANALYTICS_TOKEN = 'YOUR_CLOUDFLARE_ANALYTICS_TOKEN'
   ```
   with
   ```python
   CF_ANALYTICS_TOKEN = '0123456789abcdef...'
   ```
7. Run `python3 src/build.py`, commit and push. The beacon is added to `index.html`, `waitlist.html` and `privacy.html`.
8. Visit the site, wait a few minutes, and refresh Web Analytics. You should see yourself.

The token is not a secret. It appears in the page source for every visitor, which is how Cloudflare works.

Because the site is under `daiwikkhedekar.me/bodi/`, filter by path `/bodi/` in Web Analytics if that domain also hosts other things.

## Campaign tracking (already built in)

Add tags to every link you post:

```
https://daiwikkhedekar.me/bodi/?utm_source=reddit&utm_campaign=r-adhd
https://daiwikkhedekar.me/bodi/?utm_source=tiktok&utm_campaign=video-1
```

Each signup saves `utm_source`, `utm_medium`, `utm_campaign`, `ref` (who invited them) and the referring site. They're remembered in the visitor's browser, so a signup later, or on the waitlist page, still carries the original source. Find them in the `Users` and `Events` tabs of the sheet.

## Update the privacy page when you switch it on

`privacy.html` already mentions simple visit counts from Cloudflare Web Analytics. If you ever add other analytics tools, add them there too.
