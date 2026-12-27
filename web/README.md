# Bodi website and API

Next.js 16 app: onboarding, a dashboard of every study session, the lock-in tab, progress, group challenges, and the API the Chrome extension pairs with. The landing page and waitlist are built into `bodi-site/`; `scripts/sync-landing.mjs` copies them to `public/`, and `/` shows them to anyone without a workspace. Bodi Vision and texting are not part of this build.

## Run it

```bash
cd web
npm ci
npm run dev           # http://localhost:3000, in-memory store unless a database is set
npm test              # offline tests with mocked AI providers
```

Copy `.env.example` to `.env.local` for keys. Without any AI key, Bodi falls back to built-in rules for basic commands.

## How it fits together

- With Clerk set up, people sign up at `/signup` or log in at `/login`. `POST /api/account` then checks their Clerk session once and sets Bodi's own HTTP-only `bodi_auth` cookie (30 days from last use), which everything else relies on. A workspace already in the browser is kept and becomes the account's. Without Clerk, `POST /api/start` creates a workspace that belongs to the browser (about 13 months). Only the token's hash is stored. `proxy.ts` sends browsers without the cookie to `/onboarding`.
- Each workspace has one long-lived session. The extension pairs to it with a single-use code that lasts five minutes. Either side can make it: the site (`/api/pair/code`, used when the setup page can see the extension) or the extension, whose popup shows a code to paste on the setup page (`/api/pair/claim`). Tokens (`bw_` web, `be_` extension) are 256-bit and stored as SHA-256 hashes.
- `POST /api/agent` runs one turn of the browser agent. The extension sends the goal and the results of earlier actions. The server returns up to six validated actions or a final reply, with at most 30 actions per request. ElevenLabs goes first, then Groq, then Nebius, then rules.
- `Find/Open/Read from Drive: ...` and `Find/Open from Classroom, Meet or Slack: ...` are looked up by the server with the person's own connection and never go to the AI.
- `lib/ai-budget.ts` caps AI calls for the whole site per UTC day (`BODI_AI_DAILY_CALLS`, default 3000).

## Deploy

1. Create a database. Either run `supabase/schema.sql` in a Supabase project's SQL editor and set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, or run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f postgres/schema.sql` on PostgreSQL 13+ and set `DATABASE_URL`. Without one, serverless instances lose sessions.
2. Host `web/` as a Next.js app (Vercel: set Root Directory to `web`). Set every variable server-side, never with `NEXT_PUBLIC_`.
3. Point the extension at the site: see `extension/lib/config.js`.
4. Check `GET /api/status`. It reports the database and what is wrong with it, if anything, the preferred AI provider and whether the last AI call worked.

### Enable accounts (Clerk)

1. Run the schema file again. It adds `users.clerk_user_id`.
2. Create an application at clerk.com and set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` on the host.
3. Redeploy: the publishable key is built into the pages. `GET /api/status` should say `"accounts":"ready"`.

Development keys (`pk_test_`) work on a `vercel.app` address, for up to 100 users. Production keys need a domain you own. `clerkMiddleware()` is left out on purpose: with development keys it would redirect visitors to the landing page.

### Enable Bodi Pro (Stripe)

1. Run the schema file again, or `supabase/2026-12-27-pro-and-agents.sql` alone on a database from before 27 December 2026.
2. In Stripe, turn on Managed Payments. Add a webhook to `/api/billing/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `charge.refunded`.
3. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` on the host. Settings > Plan then shows the prices, which live in `lib/plan.ts`. Try it with Stripe's test keys first.
4. For launch, set `BODI_LAUNCH` to the date. Set the same `PLAN_SECRET` on the host and the AI Worker, and `LAUNCHED=true` on the Worker.

Until `BODI_LAUNCH` everyone has all of Pro. Afterwards they get a week of it, then Free.

### Other people's agents

`/api/mcp` is a remote MCP server with four tools: `when_busy`, `read_plan`, `suggest_tasks` and `leave_note`. Clients sign in with OAuth 2.1 (PKCE, client ID metadata documents or dynamic registration) and the person says yes at `/connect`. Suggestions wait in the planner. Nothing here can reach the browser.

### Enable ElevenLabs

1. Put an Agents-enabled `ELEVENLABS_API_KEY` in `web/.env.local` and run `node --env-file=.env.local scripts/setup-elevenlabs.mjs`. It creates or verifies the private, text-only "Bodi Chrome Agent" and prints its `ELEVENLABS_AGENT_ID`.
2. Set both variables on the host and redeploy.
3. Add `GROQ_API_KEY` so Bodi can switch over when ElevenLabs fails. Set `BODI_AI_PROVIDER=groq` to put Groq first.

### Enable Google Drive

1. In one Google Cloud project, enable the Google Drive API and Google Picker API. Configure the OAuth consent screen for Bodi and add test accounts while the app is in Testing.
2. Create a Web application OAuth client. Add the Bodi origin to authorized JavaScript origins and register its exact `/api/integrations/google-drive/callback` URL as an authorized redirect URI. For local dev the URL is `http://localhost:3000/api/integrations/google-drive/callback`.
3. Create a browser API key restricted to the site's referrers and the Google Picker API. Set the six `GOOGLE_DRIVE_*` variables in `.env.example`. Use the numeric Cloud project number for Picker and keep the encryption key stable across deployments.
4. The tables are already in both schema files. Publish the OAuth app for external use when ready. Testing grants can expire after seven days.
5. In Bodi Settings → Google Drive, choose **Connect Google Drive**, then **Choose files**. Select individual Docs, Slides or PDFs. Google grants per-file access with `drive.file`. Bodi makes read-only requests to Drive.

In the lock-in chat or the extension, ask **Find in Drive: Biology Notes** to see matching names, **Open from Drive: Biology Notes and focus for 25 minutes** to open one match and start a timer, or **Read from Drive: Biology Notes** for a short plain-text excerpt from a Doc or Slides file. Opening files requires the paired extension. PDF files can be found and opened. The connector can be removed in Settings.

### Enable Classroom, Meet or Slack

These connections use standard API access and do not opt into a paid tier. Configure only the providers you want. Keep Google Workspace API projects on the no-cost Standard tier.

1. The `service_connections` table is already in both schema files.
2. Set `BODI_CONNECTOR_ORIGIN` to the public website origin (no trailing slash) and generate a stable `BODI_CONNECTOR_TOKEN_KEY` with `openssl rand -hex 32`. Configure the matching client ID and secret listed in `.env.example`.
3. Register `BODI_CONNECTOR_ORIGIN/api/integrations/services/callback/<provider>` as an exact OAuth redirect URI. Each row below gives the provider suffix and scope.
4. Deploy and connect a test account in **Settings → Work and study connections**. Search from Settings, then test opening a result from the lock-in chat.

| Provider | Setup and permissions | Example request |
| --- | --- | --- |
| `classroom` | Enable Google Classroom API. Request `classroom.courses.readonly` and `classroom.coursework.me.readonly` with the Google scope prefix. Use an account enrolled as a student. Check Google OAuth verification and school admin approval before rollout. | `Open from Classroom: next` |
| `meet` | Enable Google Calendar API. Request `calendar.events.readonly` with the Google scope prefix. Bodi looks for Meet links in the primary calendar over the next seven days. Set up Google OAuth verification for public use. | `Open from Meet: next` |
| `slack` | Create a Slack app with user scopes `channels:read` and `channels:history`. Enable OAuth distribution for workspaces other than the app's own. Some workspaces require an approval. Requests search up to 15 recent messages in one named public channel the user has joined. | `Open from Slack: #design checklist` |

Use a dedicated Google Cloud project for each Google integration if provider-side disconnect should revoke only that integration. Google may revoke other grants that share a Cloud project. Drive and Slides continue to use one per-file connection in Google Picker. Gmail mailbox access is excluded because server-side access to its restricted mail scopes requires a security assessment for public distribution.
