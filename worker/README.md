# Bodi AI Worker

The only path from the extension to a model. The Anthropic key lives here as a secret and never ships in the extension.

| Endpoint | Does | Model |
| --- | --- | --- |
| `POST /classify` | Is this page on task? Returns `{on_task, why}` | `claude-haiku-5-5`, low effort, structured output |
| `POST /chat` | Talk to Bodi. Persona and memory are prompt-cached. | `claude-haiku-5-5`; `claude-sonnet-5-5` when `deep: true` |
| `POST /outline` | Essay setup outline. Returns `{thesis, sections[], first_step}` | `claude-sonnet-5-5`, structured output |
| `GET /usage` | Today's calls and limits for this install | none |
| `GET /costs?days=7` | Cost per user per day. Admin token. | none |
| `PUT /admin/plan` | Put an install on `free` or `pilot`. Admin token. | none |

Opus is never used. Models, prices, budgets and limits all live in `src/config.js`.

## How it works

- **Auth.** Each request carries `X-Bodi-Install` (a random UUID the extension makes on install) and `X-Bodi-Secret` (a shared secret). Heads up: a secret inside an extension can be extracted by someone determined. It stops casual abuse. The real protection is the per-install budgets below, and you can rotate the secret if it leaks.
- **Rate limits.** 12 calls per install per minute, then a daily budget per plan.
- **Daily budgets (UTC day).** Free: 20 classify, 0 chat, 0 outline. Pilot: 200 classify, 50 chat, 5 outline (5 deep chats). New installs are `free`. Each plan also has a daily dollar ceiling (`maxCostUsd`), so one day can't pass about $1/month pace.
- **Over budget** returns HTTP 429 with `{"ok":false,"code":"budget","line":"I'm out of juice for today. Timer and blocking still work."}`. The extension shows `line`. Other failures (rate limit, model refusal, API error) also return a friendly `line`. Failed calls aren't charged to the user's budget.
- **Caching.** Bodi's persona and the user's memory are system blocks with `cache_control`. Task, time left and page title go in the last user turn, after the breakpoint. Check `cache_read` in the logs to confirm it hits.
- **Logging.** Every call writes input, output, cache read and cache write tokens plus dollars to Workers logs and to KV (`u:<day>:<install>`). `GET /costs` reads that back.
- **Errors.** `stop_reason` is checked before content is read. Refusals and truncation become a friendly line. Rate limits (429/529) from Anthropic become "I'm swamped for a sec."

## Deploy (about 10 minutes)

You need a free Cloudflare account and an Anthropic API key.

```bash
cd worker
npm install
npx wrangler login
```

Create the KV namespace and paste the printed id into `wrangler.toml` where it says `REPLACE_WITH_KV_NAMESPACE_ID`:

```bash
npx wrangler kv namespace create BODI_KV
```

Set the three secrets. Each command asks you to paste the value:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put SHARED_SECRET
npx wrangler secret put ADMIN_TOKEN
```

For `SHARED_SECRET` and `ADMIN_TOKEN`, use long random strings. `openssl rand -hex 32` makes one.

Deploy:

```bash
npx wrangler deploy
```

Wrangler prints the Worker URL (like `https://bodi-ai.<you>.workers.dev`). Check it:

```bash
curl https://bodi-ai.<you>.workers.dev/health
```

Use a **separate Anthropic key just for Bodi** and set a monthly spend limit on it in the Anthropic Console.

## Day-to-day

See what it cost:

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://bodi-ai.<you>.workers.dev/costs?days=7"
```

Each day shows `active_users`, `total_cost_usd`, `avg_cost_per_active_user_usd`, and every install with its calls, tokens and dollars.

Put a tester on the pilot plan (their install ID is in the extension's settings once Task 3 ships):

```bash
curl -X PUT -H "Authorization: Bearer $ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"id":"<install uuid>","plan":"pilot"}' https://bodi-ai.<you>.workers.dev/admin/plan
```

## Measure real cost

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run measure
```

Runs each call type a few times through the same code the Worker uses and prints tokens and dollars per call plus a monthly estimate for a heavy user. It spends a few cents.

## Tests

```bash
npm test
```

Fake KV and fake Anthropic client. Covers auth, budgets, rate limit, caching placement, model choice, refusal and error fallbacks, and the cost log.
