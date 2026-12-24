# Bodi

Bodi, the AI that gets you locked in.

- `extension/`: Bodi himself, the Chrome extension
- `worker/`: the Cloudflare Worker behind smart drift, chat and set-ups (deploys on every push that touches it)
- `web/`: Bodi's website and API: accounts, progress, groups and the browser agent (ElevenLabs, with Groq as backup). Live at usebodi.vercel.app, which is also the public address search engines are given (`SITE_URL` in `src/build.py`)
- `src/`: page source (`body.html` text and layout, `main.js` demos and funnel, CSS)
- `src/guides/`: the search guide pages (one file each; how to add one is at the top of `scripts/guides.py`). Check them with `node --test tests/seo.test.mjs`
- `bodi-site/`: the built site that GitHub Pages serves
- `.github/workflows/pages.yml`: publishes `bodi-site/` on every push to `main`

Edit files in `src/`, run `python3 src/build.py`, then commit and push. The site updates in about a minute.

See `bodi-site/README.md` to connect the waitlist to a Google Sheet.
