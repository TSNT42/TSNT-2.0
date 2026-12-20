create extension if not exists pg_cron;

select cron.schedule(
  'cache-cache-retention-cleanup',
  '0 * * * *',
  $$
    delete from public.cache_rooms where expires_at < now();
    delete from public.cache_api_attempts where created_at < now() - interval '24 hours';
  $$
);
