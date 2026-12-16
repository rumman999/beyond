-- Automatic inbox check: pg_cron calls the inbox-scan Edge Function every 30 minutes
-- during the day. The function URL and a shared secret live in Vault (set by
-- scripts/deploy-backend.sh), never in this file: the repo is public.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- When the inbox was last checked (shown in the app) and a marker so two checks never overlap.
alter table public.settings
  add column if not exists inbox_checked_at timestamptz,
  add column if not exists scan_started_at timestamptz;

-- Runs the HTTP call; reads the URL and secret from Vault at call time.
create or replace function public.svc_cron_inbox_scan() returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'beyond_project_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'beyond_cron_secret');
begin
  if base is null or secret is null then
    raise notice 'inbox cron: Vault secrets missing, skipped';
    return null;
  end if;
  return net.http_post(
    url := base || '/functions/v1/inbox-scan',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
end $$;
revoke all on function public.svc_cron_inbox_scan() from public, anon, authenticated;

-- Every 30 minutes, 08:00-22:30 Asia/Dhaka (UTC+6, no daylight saving) = 02:00-16:30 UTC.
select cron.unschedule(jobid) from cron.job where jobname = 'beyond-inbox-scan';
select cron.schedule('beyond-inbox-scan', '*/30 2-16 * * *', 'select public.svc_cron_inbox_scan()');

-- Stores the Vault values (called by the deploy script with the service connection).
create or replace function public.svc_set_vault_secret(p_name text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare
  existing uuid := (select id from vault.secrets where name = p_name);
begin
  if existing is null then
    perform vault.create_secret(p_value, p_name);
  else
    perform vault.update_secret(existing, p_value);
  end if;
end $$;
revoke all on function public.svc_set_vault_secret(text, text) from public, anon, authenticated;
