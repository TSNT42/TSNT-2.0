create table if not exists public.cache_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  name text not null,
  status text not null default 'lobby' check (status in ('lobby','running','paused','finished')),
  mode text not null check (mode in ('classic','infected')),
  play_style text not null check (play_style in ('individual','teams')),
  settings jsonb not null default '{}'::jsonb,
  polygon jsonb not null,
  organizer_token_hash text not null,
  starts_at timestamptz,
  paused_at timestamptz,
  paused_total_ms bigint not null default 0,
  next_hint_at timestamptz,
  hint_number integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours'
);

create table if not exists public.cache_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.cache_rooms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  team text,
  role text not null default 'unassigned' check (role in ('unassigned','hunter','hider','infected','survivor')),
  status text not null default 'connected' check (status in ('connected','found','left')),
  token_hash text not null,
  ready boolean not null default false,
  location_allowed boolean not null default false,
  location jsonb,
  location_updated_at timestamptz,
  accuracy_m numeric,
  outside_since timestamptz,
  found_reason text,
  found_at timestamptz,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique(room_id, name)
);

create index if not exists cache_players_room_idx on public.cache_players(room_id);
create index if not exists cache_rooms_expires_idx on public.cache_rooms(expires_at);
create index if not exists cache_players_token_idx on public.cache_players(token_hash);

create table if not exists public.cache_events (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.cache_rooms(id) on delete cascade,
  player_id uuid references public.cache_players(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cache_events_room_created_idx on public.cache_events(room_id, created_at desc);

alter table public.cache_rooms enable row level security;
alter table public.cache_players enable row level security;
alter table public.cache_events enable row level security;

revoke all on public.cache_rooms from anon, authenticated;
revoke all on public.cache_players from anon, authenticated;
revoke all on public.cache_events from anon, authenticated;
grant all on public.cache_rooms to service_role;
grant all on public.cache_players to service_role;
grant all on public.cache_events to service_role;
grant usage, select on sequence public.cache_events_id_seq to service_role;

comment on table public.cache_rooms is 'Salons Cache-cache TSNT. Accès exclusivement via Edge Function authentifiée par jeton éphémère.';
comment on table public.cache_players is 'Participants et positions privées des parties Cache-cache. Ne jamais exposer directement via Data API.';
comment on table public.cache_events is 'Historique des actions Cache-cache, accès backend uniquement.';
