-- Phase 5: Promises Logbook (PDF §4), and the weekly report moves to Friday 19:00.
-- Weeks run Saturday to Friday, so the Friday report closes the week.

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(name) between 1 and 40),
  unit text not null check (length(unit) between 1 and 20),     -- minutes, pages, words, movies…
  target numeric not null check (target > 0 and target <= 100000), -- per week
  keywords text[] not null default '{}',                           -- extra words that point to this goal
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.log_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  goal_id uuid not null references public.goals on delete cascade,
  amount numeric not null check (amount > 0 and amount <= 100000),
  logged_on date not null,          -- the user's local date
  note text,                        -- the sentence it came from
  source text not null default 'manual' check (source in ('rule', 'ai', 'manual')),
  created_at timestamptz not null default now()
);
create index log_entries_week on public.log_entries (user_id, logged_on);

-- The app manages goals and entries directly (owner only); sentences are parsed by the log function.
do $$
declare t text;
begin
  foreach t in array array['goals', 'log_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy owner_all on public.%I for all to authenticated
         using (user_id = auth.uid() and public.is_allowed())
         with check (user_id = auth.uid() and public.is_allowed())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- An entry may only point at one of the user's own goals.
create or replace function public.log_entry_goal_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.goals g where g.id = new.goal_id and g.user_id = new.user_id) then
    raise exception 'goal does not belong to this user';
  end if;
  return new;
end $$;
create trigger log_entry_goal_owner before insert or update on public.log_entries
  for each row execute function public.log_entry_goal_owner();

-- Weekly report: Friday 19:00 local (was Sunday).
create or replace function public.svc_cron_hourly() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  tz text := coalesce((select timezone from public.settings limit 1), 'Asia/Dhaka');
  local_ts timestamp := now() at time zone tz;
  h int := extract(hour from local_ts);
  dow int := extract(dow from local_ts);  -- 0 = Sunday … 5 = Friday
  done text := '';
begin
  if h = 7 then
    perform public.svc_call_function('brief', '{"kind":"daily"}');
    done := done || 'brief ';
  end if;
  if dow = 5 and h = 19 then
    perform public.svc_call_function('brief', '{"kind":"weekly"}');
    done := done || 'weekly';
  end if;
  return nullif(done, '');
end $$;
revoke all on function public.svc_cron_hourly() from public, anon, authenticated;
