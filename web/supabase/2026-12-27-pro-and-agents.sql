-- Run once in Supabase (SQL Editor > New query > paste > Run). Safe to run again. Turns on Bodi Pro and agent connections.

-- ---------- 27 December 2026: Bodi Pro, and other AI agents ----------
-- What someone has paid for. No row means they haven't: the site works out testing, trial or Free (lib/billing.ts).
-- Stripe holds the money side; card details never come here. id is the workspace.
create table if not exists bodi_plans (
  id uuid primary key references users(id) on delete cascade,
  plan text not null check (plan in ('pro', 'founding', 'lifetime')),
  status text not null check (status in ('active', 'past_due', 'ended')),
  billing text not null check (billing in ('month', 'year', 'once')),
  customer text,
  -- The Stripe subscription, or the payment for Lifetime.
  reference text not null,
  renews_at timestamptz,
  ending boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists bodi_plans_plan on bodi_plans(plan);
create index if not exists bodi_plans_reference on bodi_plans(reference);

-- Apps that introduced themselves so someone can connect them (OAuth client registration).
create table if not exists bodi_agent_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  redirect_uris jsonb not null,
  created_at timestamptz not null default now()
);
-- A connected agent. Only hashes of its keys are kept.
create table if not exists bodi_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  client_id text not null,
  name text not null check (char_length(name) between 1 and 80),
  host text not null,
  -- True once the person lets it add to the plan without asking each time.
  auto boolean not null default false,
  access_hash text, access_expires timestamptz,
  refresh_hash text, refresh_expires timestamptz,
  old_refresh_hash text, refreshed_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists bodi_agents_user on bodi_agents(user_id);
create index if not exists bodi_agents_access on bodi_agents(access_hash);
create index if not exists bodi_agents_refresh on bodi_agents(refresh_hash);
create index if not exists bodi_agents_old_refresh on bodi_agents(old_refresh_hash);
-- One-minute codes swapped for keys when connecting.
create table if not exists bodi_agent_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  user_id uuid not null references users(id) on delete cascade,
  client_id text not null, name text not null, host text not null,
  redirect_uri text not null, challenge text not null,
  used boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists bodi_agent_codes_user on bodi_agent_codes(user_id);
-- What agents sent: steps for the plan, which wait for a yes, and notes.
create table if not exists bodi_agent_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  agent_id uuid not null references bodi_agents(id) on delete cascade,
  kind text not null check (kind in ('task', 'note')),
  text text not null check (char_length(text) between 1 and 500),
  minutes int, at timestamptz, due text,
  state text not null default 'waiting' check (state in ('waiting', 'added', 'dismissed')),
  -- False while something an agent added by itself hasn't been shown yet.
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists bodi_agent_items_user on bodi_agent_items(user_id, created_at);
-- When someone is busy, as times only and never names. Sent by their browser while an agent is connected.
create table if not exists bodi_busy (
  id uuid primary key references users(id) on delete cascade,
  spans jsonb not null,
  timezone text not null,
  updated_at timestamptz not null default now()
);
alter table bodi_plans enable row level security;
alter table bodi_agent_clients enable row level security;
alter table bodi_agents enable row level security;
alter table bodi_agent_codes enable row level security;
alter table bodi_agent_items enable row level security;
alter table bodi_busy enable row level security;
revoke all on bodi_plans, bodi_agent_clients, bodi_agents, bodi_agent_codes, bodi_agent_items, bodi_busy from anon, authenticated;
grant select, insert, update, delete on bodi_plans, bodi_agent_clients, bodi_agents, bodi_agent_codes, bodi_agent_items, bodi_busy to service_role;
