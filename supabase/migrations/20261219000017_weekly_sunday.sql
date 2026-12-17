-- Weekly flight report back on Sunday 19:00 (as in the PDF). Weeks run Monday to Sunday.
create or replace function public.svc_cron_hourly() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  tz text := coalesce((select timezone from public.settings limit 1), 'Asia/Dhaka');
  local_ts timestamp := now() at time zone tz;
  h int := extract(hour from local_ts);
  dow int := extract(dow from local_ts);  -- 0 = Sunday … 6 = Saturday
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
  if dow = 0 and h = 19 then
    perform public.svc_call_function('brief', '{"kind":"weekly"}');
    done := done || 'weekly';
  end if;
  return nullif(trim(done), '');
end $$;
revoke all on function public.svc_cron_hourly() from public, anon, authenticated;
