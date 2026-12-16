-- Phase 4: morning brief (07:00) and weekly report (Sunday 19:00), plus push bookkeeping (PDF §2).

create table public.briefs (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,                 -- the user's local date
  content jsonb not null,            -- summary, meetings, emails, news (see _shared/brief.ts)
  model text,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table public.weekly_reports (
  user_id uuid not null references auth.users on delete cascade,
  week_end date not null,            -- the Sunday it was written (local date)
  content jsonb not null,            -- numbers, wins, next (see _shared/brief.ts)
  model text,
  created_at timestamptz not null default now(),
  primary key (user_id, week_end)
);

alter table public.briefs enable row level security;
alter table public.weekly_reports enable row level security;
create policy owner_read on public.briefs for select to authenticated using (user_id = auth.uid() and public.is_allowed());
create policy owner_read on public.weekly_reports for select to authenticated using (user_id = auth.uid() and public.is_allowed());
grant select on public.briefs, public.weekly_reports to authenticated;
revoke all on public.briefs, public.weekly_reports from anon;

-- "Meeting soon" notification is sent once per meeting.
alter table public.meeting_preps add column if not exists notified_at timestamptz;

-- Calls an Edge Function with the scheduler secret (both from Vault).
create or replace function public.svc_call_function(fn text, body jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'beyond_project_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'beyond_cron_secret');
begin
  if base is null or secret is null then
    raise notice 'cron: Vault secrets missing, % skipped', fn;
    return null;
  end if;
  return net.http_post(
    url := base || '/functions/v1/' || fn,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body := body,
    timeout_milliseconds := 150000
  );
end $$;
revoke all on function public.svc_call_function(text, jsonb) from public, anon, authenticated;

-- Runs at minute 0 of every hour and picks what is due in the user's timezone.
create or replace function public.svc_cron_hourly() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  tz text := coalesce((select timezone from public.settings limit 1), 'Asia/Dhaka');
  local_ts timestamp := now() at time zone tz;
  h int := extract(hour from local_ts);
  dow int := extract(dow from local_ts);  -- 0 = Sunday
  done text := '';
begin
  if h = 7 then
    perform public.svc_call_function('brief', '{"kind":"daily"}');
    done := done || 'brief ';
  end if;
  if dow = 0 and h = 19 then
    perform public.svc_call_function('brief', '{"kind":"weekly"}');
    done := done || 'weekly';
  end if;
  return nullif(done, '');
end $$;
revoke all on function public.svc_cron_hourly() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'beyond-hourly';
select cron.schedule('beyond-hourly', '0 * * * *', 'select public.svc_cron_hourly()');
