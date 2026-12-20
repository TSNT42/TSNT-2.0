alter table public.cache_players
  add column if not exists hint_location jsonb,
  add column if not exists hint_accuracy_m numeric,
  add column if not exists hint_location_updated_at timestamptz,
  add column if not exists hint_number integer not null default 0;
