create table if not exists public.cache_api_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  action text not null check (action in ('create','join')),
  created_at timestamptz not null default now()
);
create index if not exists cache_api_attempts_lookup_idx on public.cache_api_attempts(ip_hash, action, created_at desc);
alter table public.cache_api_attempts enable row level security;
revoke all on public.cache_api_attempts from anon, authenticated;
grant all on public.cache_api_attempts to service_role;
grant usage, select on sequence public.cache_api_attempts_id_seq to service_role;
comment on table public.cache_api_attempts is 'Compteurs anti-abus Cache-cache, IP hachées uniquement, backend privé.';
