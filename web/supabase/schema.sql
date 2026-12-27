-- Bodi schema. Run in the SQL editor of a Supabase project used only for Bodi. Safe to rerun.
-- Stop before touching anything if this database already belongs to another app.
do $$ begin
  if to_regclass('public.users') is not null and not exists (
    select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = 'current_session_id'
  ) then
    raise exception 'This project already has a "users" table from another app. Nothing was changed. Create a new, empty project for Bodi and run this there.';
  end if;
end $$;

create extension if not exists pgcrypto;

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  web_token_hash text unique not null,
  task text not null check (char_length(task) between 1 and 200),
  duration int not null check (duration between 1 and 90),
  status text not null check (status in ('active','break','completed','stopped')),
  started_at timestamptz not null,
  ends_at timestamptz not null,
  expires_at timestamptz not null,
  pairing_hash text unique,
  pairing_expires_at timestamptz,
  pairing_used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists connections (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions(id) on delete cascade,
  device text not null check (device in ('extension')),
  token_hash text unique,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists one_active_extension on connections(session_id) where device = 'extension' and revoked_at is null;
create index if not exists connections_session on connections(session_id);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions(id) on delete cascade,
  event_id uuid not null,
  type text not null,
  data jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (session_id, event_id)
);
create index if not exists events_session_created on events(session_id, created_at desc);

create table if not exists commands (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions(id) on delete cascade,
  type text not null check (type in ('setup_workspace','start_focus','start_break','stop_focus','agent_task')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','executed','failed')),
  source text not null default 'web',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  acked_at timestamptz,
  error text
);
create index if not exists commands_session_status on commands(session_id, status);

-- Deny all anonymous access: RLS on, no policies. Server uses the service role.
alter table sessions enable row level security;
alter table connections enable row level security;
alter table events enable row level security;
alter table commands enable row level security;

-- Bodi uses the Data API with the server key. Grant access explicitly for
-- projects that do not automatically expose new tables to service_role.
grant usage on schema public to service_role;
grant select, insert, update on public.sessions, public.connections, public.commands to service_role;
grant select, insert on public.events to service_role;

-- Cleanup of expired guest data (run manually or via pg_cron after the demo).
create or replace function cleanup_expired_guests() returns void language sql as $$
  delete from sessions where expires_at < now();
$$;

-- Diagnostics: the last AI call per flow (provider and result code only, no content).
create table if not exists ai_health (
  flow text primary key,
  result text not null,
  received_at timestamptz not null default now()
);
alter table ai_health enable row level security;
grant all on table ai_health to service_role;

-- Workspaces. There is no sign-up or password: a visitor who agrees to the Terms gets a private
-- workspace tied to their browser by a long-lived cookie (user_logins). The extension
-- pairs to its one long-lived session, and each focus block is a run of events inside it, so the
-- dashboard history survives across many lock-ins.
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text check (name is null or char_length(name) between 1 and 80),
  terms_version text not null,
  terms_accepted_at timestamptz not null,
  onboarded_at timestamptz,
  current_session_id uuid references sessions(id) on delete set null,
  created_at timestamptz not null default now()
);

-- How the user wants Bodi to sound (Settings → Bodi's personality). Optional; Bodi's default voice when null.
alter table users add column if not exists personality text check (personality is null or char_length(personality) between 1 and 300);
-- The Clerk account that owns this workspace; null while it only belongs to one browser. Sign-in needs this column.
alter table users add column if not exists clerk_user_id text unique;
alter table sessions add column if not exists user_id uuid references users(id) on delete cascade;
create index if not exists sessions_user on sessions(user_id) where user_id is not null;
create index if not exists events_session_occurred on events(session_id, occurred_at desc);

-- Credentials for the optional per-file Google Drive integration.
create table if not exists google_drive_connections (
  user_id uuid primary key references users(id) on delete cascade,
  id uuid not null,
  encrypted_token text not null
);
alter table google_drive_connections enable row level security;
revoke all on public.google_drive_connections from public, anon, authenticated;
grant select, insert, update, delete on public.google_drive_connections to service_role;

-- OAuth credentials for optional work and study connections.
create table if not exists service_connections (
  user_id uuid not null references users(id) on delete cascade,
  provider text not null check (provider in ('classroom','meet','slack')),
  id uuid not null,
  encrypted_token text not null,
  primary key (user_id, provider)
);
alter table service_connections enable row level security;
revoke all on public.service_connections from public, anon, authenticated;
grant select, insert, update, delete on public.service_connections to service_role;

create table if not exists user_logins (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists user_logins_user on user_logins(user_id);

alter table users enable row level security;
alter table user_logins enable row level security;
grant select, insert, update, delete on public.users, public.user_logins to service_role;
grant delete on public.sessions to service_role;

-- Guest sessions expire; workspaces are kept until their owner deletes them (or their login lapses).
-- A workspace whose browser cookie has lapsed can't be reached any more, so it goes too (its sessions cascade).
create or replace function cleanup_expired_guests() returns void language sql as $$
  delete from sessions where expires_at < now() and user_id is null;
  delete from users u where u.clerk_user_id is null and u.created_at < now() - interval '1 day'
    and not exists (select 1 from user_logins l where l.user_id = u.id and l.expires_at > now());
  delete from user_logins where expires_at < now();
$$;

-- Private invite-only groups. The workspace cookie is checked by the app before using these functions.
create table if not exists group_challenges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique check (invite_code ~ '^[ABCDEFGHJKMNPQRSTVWXYZ0-9]{12}$')
);

create table if not exists group_challenge_members (
  challenge_id uuid not null references group_challenges(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists group_challenge_members_user on group_challenge_members(user_id);
create index if not exists group_challenges_owner on group_challenges(owner_id);
create index if not exists events_challenge_finishes on events(session_id, occurred_at)
  where data ? 'lockinStartedAt';

create or replace function create_group_challenge(p_user uuid, p_name text, p_code text)
returns uuid language sql as $$
  with new_group as (
    insert into group_challenges(owner_id, name, invite_code) values (p_user, p_name, p_code)
    on conflict (invite_code) do nothing returning id
  )
  insert into group_challenge_members(challenge_id, user_id) select id, p_user from new_group
  returning challenge_id;
$$;

create or replace function join_group_challenge(p_user uuid, p_code text)
returns uuid language sql as $$
  with target as (
    select id from group_challenges where invite_code = p_code
  ), joined as (
    insert into group_challenge_members(challenge_id, user_id) select id, p_user from target
    on conflict (challenge_id, user_id) do nothing
  )
  select id from target;
$$;

create or replace function list_group_challenges(p_user uuid)
returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'name', g.name, 'inviteCode', g.invite_code, 'members', board.members
  ) order by mine.joined_at desc, g.id), '[]'::jsonb)
  from group_challenge_members mine
  join group_challenges g on g.id = mine.challenge_id
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
      'id', u.id, 'name', u.name, 'lockIns', score.total, 'joinedAt', m.joined_at, 'focusing',
      coalesce(s.status = 'active' and s.ends_at > now() and s.expires_at > now(), false)
    ) order by score.total desc, m.joined_at, u.id) as members
    from group_challenge_members m
    join users u on u.id = m.user_id
    left join sessions s on s.id = u.current_session_id and s.user_id = u.id
    cross join lateral (
      select count(*) as total from (
        select owned.id, (e.data->>'lockinStartedAt')::timestamptz as started_at
        from sessions owned
        join events e on e.session_id = owned.id
        where owned.user_id = u.id and e.occurred_at between m.joined_at and now()
          and e.data ? 'lockinStartedAt'
          and (e.data->>'lockinFinishedAt')::timestamptz >= m.joined_at
        union
        -- The countdown can expire while a member has Bodi closed.
        select s.id, s.started_at
        where s.status = 'active' and s.expires_at > now()
          and s.ends_at between m.joined_at and now()
          and lower(s.task) not in ('setting up bodi', 'getting started')
      ) timers
    ) score
    where m.challenge_id = g.id
  ) board
  where mine.user_id = p_user;
$$;
alter table group_challenges enable row level security;
alter table group_challenge_members enable row level security;
grant select, insert on group_challenges, group_challenge_members to service_role;
revoke execute on function create_group_challenge(uuid, text, text), join_group_challenge(uuid, text), list_group_challenges(uuid) from public, anon, authenticated;
grant execute on function create_group_challenge(uuid, text, text), join_group_challenge(uuid, text), list_group_challenges(uuid) to service_role;

-- AI calls made per day across everyone, so one bad day can't run up a bill (see lib/ai-budget.ts).
create table if not exists ai_usage (
  day date primary key,
  calls int not null default 0
);
-- Counts one call and returns true, or returns false once the day's cap is reached.
create or replace function claim_ai_call(p_cap int) returns boolean language sql as $$
  with counted as (
    insert into ai_usage as u (day, calls) select (now() at time zone 'utc')::date, 1 where p_cap > 0
    on conflict (day) do update set calls = u.calls + 1 where u.calls < p_cap
    returning 1
  )
  select exists (select 1 from counted);
$$;
alter table ai_usage enable row level security;
grant select, insert, update on ai_usage to service_role;
revoke execute on function claim_ai_call(int) from public, anon, authenticated;
grant execute on function claim_ai_call(int) to service_role;

-- ---------- December 2026: tasks, focus rooms, public groups, feedback ----------
-- One task list per workspace. A task with a time ("at") is a planned block.
create table if not exists bodi_tasks (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  task text not null check (char_length(task) between 1 and 200),
  minutes int not null check (minutes between 1 and 90),
  at timestamptz,
  due text check (due ~ '^\d{4}-\d\d-\d\d$'),
  done_at timestamptz,
  -- How many times the block was missed and moved, for the weekly review.
  moves int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists bodi_tasks_user on bodi_tasks(user_id, created_at);

-- Public groups anyone can find. Reports go to group_reports; removed people can't rejoin.
alter table group_challenges add column if not exists is_public boolean not null default false;
alter table group_challenges add column if not exists about text check (about is null or char_length(about) between 1 and 200);
create index if not exists group_challenges_public on group_challenges(id) where is_public;
create table if not exists group_removed (
  challenge_id uuid not null references group_challenges(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  primary key (challenge_id, user_id)
);
create table if not exists group_reports (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references group_challenges(id) on delete cascade,
  reporter_id uuid not null references users(id) on delete cascade,
  member_id uuid references users(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists group_reports_group on group_reports(challenge_id);

-- A focus room: people in a group start a block together on one countdown.
create table if not exists focus_rooms (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references group_challenges(id) on delete cascade,
  minutes int not null check (minutes between 1 and 90),
  starts_at timestamptz not null,
  ends_at timestamptz not null
);
create index if not exists focus_rooms_group on focus_rooms(challenge_id, ends_at);
create table if not exists focus_room_members (
  room_id uuid not null references focus_rooms(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  primary key (room_id, user_id)
);

-- "Tell Bodi what went wrong". actions holds Bodi's last few actions, only when the person ticked the box.
create table if not exists bodi_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 2000),
  actions jsonb,
  created_at timestamptz not null default now()
);

-- The three numbers for the pilot: select * from pilot_numbers;
create or replace view pilot_numbers as
with people as (
  select u.id, u.created_at,
    exists (select 1 from sessions s join commands c on c.session_id = s.id
      where s.user_id = u.id and c.status = 'executed' and c.type in ('agent_task','setup_workspace')) as did_setup,
    exists (select 1 from sessions s join events e on e.session_id = s.id
      where s.user_id = u.id and e.data ? 'lockinStartedAt') as did_block,
    exists (select 1 from sessions s join events e on e.session_id = s.id
      where s.user_id = u.id and e.type = 'session_started'
        and e.occurred_at between u.created_at + interval '1 day' and u.created_at + interval '7 days') as came_back
  from users u where u.onboarded_at is not null
)
select count(*) as people,
  count(*) filter (where did_setup) as finished_first_setup,
  count(*) filter (where did_block) as finished_first_block,
  count(*) filter (where came_back) as came_back_within_a_week
from people;

alter table bodi_tasks enable row level security;
alter table group_removed enable row level security;
alter table group_reports enable row level security;
alter table focus_rooms enable row level security;
alter table focus_room_members enable row level security;
alter table bodi_feedback enable row level security;
revoke all on bodi_tasks, group_removed, group_reports, focus_rooms, focus_room_members, bodi_feedback, pilot_numbers from public, anon, authenticated;
grant select, insert, update, delete on bodi_tasks, group_removed, group_reports, focus_rooms, focus_room_members, bodi_feedback to service_role;
grant update, delete on group_challenges, group_challenge_members to service_role;
grant select on pilot_numbers to service_role;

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
