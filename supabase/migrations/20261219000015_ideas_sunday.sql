-- Content ideas move to Sunday 08:00 (start of the Bangladesh work week), and a nightly
-- clean-up at 03:00 keeps the free 500 MB database small.

create or replace function public.svc_cleanup() returns void
language sql security definer set search_path = public as $$
  delete from ai_calls where created_at < now() - interval '30 days';
  delete from ai_usage where day < current_date - 60;
  delete from briefs where day < current_date - 90;
  delete from weekly_reports where week_end < current_date - 400;
  delete from email_triage where status in ('done', 'dismissed') and updated_at < now() - interval '60 days';
  delete from followups where status in ('replied', 'nudged', 'dismissed', 'expired') and updated_at < now() - interval '60 days';
  delete from meeting_preps where end_at < now() - interval '30 days';
  delete from content_ideas where status in ('new', 'dismissed') and created_at < now() - interval '60 days';
  delete from receipts where status = 'ignored' and updated_at < now() - interval '120 days';
  -- History of approvals is kept for a year.
  delete from actions where status <> 'pending' and decided_at < now() - interval '365 days';
$$;
revoke all on function public.svc_cleanup() from public, anon, authenticated;

create or replace function public.svc_cron_hourly() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  tz text := coalesce((select timezone from public.settings limit 1), 'Asia/Dhaka');
  local_ts timestamp := now() at time zone tz;
  h int := extract(hour from local_ts);
  dow int := extract(dow from local_ts);  -- 0 = Sunday … 5 = Friday
  backlog boolean := coalesce((select not receipts_backfill_done from public.settings limit 1), false);
  done text := '';
begin
  if h = 7 then
    perform public.svc_call_function('brief', '{"kind":"daily"}');
    done := done || 'brief ';
  end if;
  if h = 3 then
    perform public.svc_cleanup();
    done := done || 'cleanup ';
  end if;
  if dow = 0 and h = 8 then
    perform public.svc_call_function('socials', '{"op":"ideas"}');
    done := done || 'ideas ';
  end if;
  if h = 9 or (backlog and h between 7 and 23) then
    perform public.svc_call_function('money', '{}');
    done := done || 'money ';
  end if;
  if dow = 5 and h = 19 then
    perform public.svc_call_function('brief', '{"kind":"weekly"}');
    done := done || 'weekly';
  end if;
  return nullif(trim(done), '');
end $$;
revoke all on function public.svc_cron_hourly() from public, anon, authenticated;
