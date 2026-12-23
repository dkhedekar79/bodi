# Bodi AI Worker

The only path from the extension to a model. The model is **Groq** (open gpt-oss models). The key is a Worker secret and never ships in the extension.

| Endpoint | Does | Model |
| --- | --- | --- |
| `POST /classify` | Is this page on task? Returns `{on_task, why}` | `openai/gpt-oss-20b`, JSON mode |
| `POST /chat` | Talk to Bodi. May return one tool call as `action` | `openai/gpt-oss-20b`; `openai/gpt-oss-120b` when `deep: true` |
| `POST /outline` | Essay outline as an `insert_outline` tool call | `openai/gpt-oss-120b` |
| `POST /plan` | "Set me up". Returns `{title, matched, reply, ask, steps}` as JSON. Takes the person's saved setups (`habits`) so it can reuse how they like a kind of job done, or say it's a first time and ask. `feedback` + `previous` change a plan. | `openai/gpt-oss-120b`, JSON mode |
| `GET /admin/errors` | The last 50 AI failures with the real cause (3 days). Admin token. | none |
| `GET /usage` | Today's calls and limits for this install | none |
| `GET /costs?days=7` | Cost per user per day. Admin token. | none |
| `PUT /admin/plan` | Put an install on `free`, `pro`, `founding`, `lifetime` or `pilot`. Admin token. | none |

Models, prices, budgets and limits all live in `src/config.js`. `src/groq.js` is the only file that knows about Groq.

## Deploy without a terminal (GitHub does it)

1. Cloudflare account (free) at dash.cloudflare.com. Create an API token from the **Edit Cloudflare Workers** template, and copy your **Account ID** (Workers overview, right side).
2. Groq key from console.groq.com > API Keys.
3. GitHub repo > Settings > Secrets and variables > Actions > **Secrets**, add: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `GROQ_API_KEY`, `SHARED_SECRET` and `ADMIN_TOKEN` (the last two: any long random strings you make up; keep `SHARED_SECRET`, the extension needs the same one).
4. Actions > **Deploy AI worker** > Run workflow. It tests, deploys, creates the storage, and sets the secrets. The run log shows the Worker URL (`https://bodi-ai.<you>.workers.dev`).

It redeploys itself whenever `worker/` changes on `main`.

## How it works

- **Auth.** Each request carries `X-Bodi-Install` (a random UUID the extension makes on install) and `X-Bodi-Secret` (a shared secret). Heads up: a secret inside an extension can be extracted by someone determined. It stops casual abuse. The real protection is the per-install budgets below, and you can rotate the secret if it leaks.
- **Rate limits.** 12 calls per install per minute, then a daily budget per plan.
- **Plans and daily budgets (UTC day), in `src/config.js`.** Free: 30 page checks, 10 chats, 1 setup (outline or plan), about 1p of AI a day. Pro (also `trial`, `founding`, `lifetime`, `pilot`): 300 checks, 200 chats, 30 setups, 15 deep chats, capped at $0.06 a day. A plan set with `/admin/plan` wins. Before launch (`PILOT = true`) everyone else is `pilot`. At launch set `PILOT = false` (or the `LAUNCHED=true` var): each install gets 7 days of `trial` from its first call, then `free`. Every answer carries `plan`, `pro` and `trialEndsAt`, and a Free install that hits a limit gets a line pointing at Pro with `upgrade: true`.
- **Overall daily cap.** All installs together stop at $1 a day (`DAILY_CAP_USD` in `src/config.js`, or a Worker variable of the same name). It is re-summed every 5 minutes, so a burst across several Worker instances can pass it slightly.
- **Over budget** returns HTTP 429 with `{"ok":false,"code":"budget","line":"I'm out of juice for today. Timer and blocking still work."}`. The extension shows `line`. Other failures (rate limit, model refusal, API error) also return a friendly `line`. Failed calls aren't charged to the user's budget.
- **No prompt caching** on Groq. The persona is sent each call; at about 800 tokens on the 8B model that costs a fraction of a cent per thousand calls.
- **Logging.** Every call writes input, output, cache read and cache write tokens plus dollars to Workers logs and to KV (`u:<day>:<install>`). `GET /costs` reads that back.
- **Errors.** `stop_reason` is checked before content is read. Refusals and truncation become a friendly line. Rate limits (429/529) from Groq become "I'm swamped for a sec."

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
GROQ_API_KEY=gsk_... npm run measure
```

Runs each call type a few times through the same code the Worker uses and prints tokens and dollars per call plus a monthly estimate for a heavy user. It spends a few cents.

## Tests

```bash
npm test
```

Fake KV and fake model client. Covers auth, budgets, rate limit, model choice, refusal and error fallbacks, and the cost log.
