-- Inbox check hours: every 30 minutes from 06:30 to 00:00 (midnight) in the user's timezone
-- (settings.timezone, default Asia/Dhaka). The job fires every 30 minutes and the function
-- skips the quiet hours, so the window can be changed here without cron arithmetic in UTC.

create or replace function public.svc_cron_inbox_scan() returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'beyond_project_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'beyond_cron_secret');
  tz text := coalesce((select timezone from public.settings limit 1), 'Asia/Dhaka');
  local_time time := (now() at time zone tz)::time;
begin
  -- Quiet hours: 00:01-06:29 local. The 00:00 run is the last one, 06:30 the first.
  if local_time > time '00:05' and local_time < time '06:25' then
    return null;
  end if;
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

select cron.unschedule(jobid) from cron.job where jobname = 'beyond-inbox-scan';
select cron.schedule('beyond-inbox-scan', '0,30 * * * *', 'select public.svc_cron_inbox_scan()');
