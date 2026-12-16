-- Phase 7: Socials (PDF §6). Monday: 3 content ideas from his week. Comment replies are drafted on
-- request and copied by him. Beyond never posts anything.

create table public.content_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  week_start date not null,          -- Monday the ideas are for (local date)
  title text not null,
  hook text not null,                -- an opening line he could use
  outline text[] not null default '{}',
  platform text,
  based_on text,                     -- what from his week inspired it (no private details)
  status text not null default 'new' check (status in ('new', 'saved', 'used', 'dismissed')),
  model text,
  created_at timestamptz not null default now()
);
create index content_ideas_week on public.content_ideas (user_id, week_start desc);

alter table public.content_ideas enable row level security;
create policy owner_read on public.content_ideas for select to authenticated using (user_id = auth.uid() and public.is_allowed());
create policy owner_status on public.content_ideas for update to authenticated
  using (user_id = auth.uid() and public.is_allowed()) with check (user_id = auth.uid() and public.is_allowed());
grant select on public.content_ideas to authenticated;
grant update (status) on public.content_ideas to authenticated;
revoke all on public.content_ideas from anon;

-- How he writes and where he posts (edited on the Socials screen).
alter table public.settings add column if not exists social_voice text not null default '';
alter table public.settings add column if not exists social_platforms text[] not null default '{linkedin}';

-- Hourly timer: + Monday 08:00 content ideas.
create or replace function public.svc_cron_hourly() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  tz text := coalesce((select timezone from public.settings limit 1), 'Asia/Dhaka');
  local_ts timestamp := now() at time zone tz;
  h int := extract(hour from local_ts);
  dow int := extract(dow from local_ts);  -- 0 = Sunday, 1 = Monday … 5 = Friday
  backlog boolean := coalesce((select not receipts_backfill_done from public.settings limit 1), false);
  done text := '';
begin
  if h = 7 then
    perform public.svc_call_function('brief', '{"kind":"daily"}');
    done := done || 'brief ';
  end if;
  if dow = 1 and h = 8 then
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
