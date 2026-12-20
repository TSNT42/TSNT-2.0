alter table public.cache_rooms
  drop constraint if exists cache_rooms_code_check,
  add constraint cache_rooms_code_check check (code ~ '^[A-HJ-NP-Z2-9]{8}$');
alter table public.cache_rooms add column if not exists finished_reason text;
