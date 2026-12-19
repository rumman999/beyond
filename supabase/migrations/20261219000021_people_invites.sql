-- Several people can use Beyond: an allowlist (owner + members) and one-time invite links.
-- Each person's data stays private to them (every table is per user_id with owner-only policies).
-- Timer jobs now run once per connected, allowed person.

create table if not exists public.allowed_users (
  email text primary key check (email = lower(email)),
  role text not null default 'member' check (role in ('owner', 'member')),
  added_at timestamptz not null default now(),
  added_by uuid references auth.users on delete set null
);
insert into public.allowed_users (email, role)
select lower(allowed_email), 'owner' from public.app_config
on conflict (email) do update set role = 'owner';

alter table public.allowed_users enable row level security;
create policy allowed_read on public.allowed_users for select to authenticated using (public.is_allowed());
grant select on public.allowed_users to authenticated;
revoke all on public.allowed_users from anon;

-- Everything (policies, RPCs) goes through is_allowed(), so this one change opens the app to every allowed person.
create or replace function public.is_allowed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.allowed_users where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- Invite links: only a SHA-256 hash of the code is stored. One use, short expiry.
create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  created_by uuid references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by_email text
);
alter table public.invites enable row level security;  -- no policies: service role only
revoke all on public.invites from anon, authenticated;

-- Atomically uses an invite and allows the email. Returns true when it worked.
create or replace function public.svc_redeem_invite(p_hash text, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  inv public.invites;
begin
  update public.invites set used_at = now(), used_by_email = lower(p_email)
  where code_hash = p_hash and used_at is null and expires_at > now()
  returning * into inv;
  if inv.id is null then return false; end if;
  insert into public.allowed_users (email, role, added_by) values (lower(p_email), 'member', inv.created_by)
  on conflict (email) do nothing;
  return true;
end $$;
revoke all on function public.svc_redeem_invite(text, text) from public, anon, authenticated;
grant execute on function public.svc_redeem_invite(text, text) to service_role;

-- People the timers work for: allowed and connected to Google, with their own timezone and backlog flag.
create or replace function public.svc_people() returns table (user_id uuid, tz text, backlog boolean)
language sql stable security definer set search_path = public as $$
  select g.user_id, coalesce(s.timezone, 'Asia/Dhaka'), coalesce(not s.receipts_backfill_done, false)
  from public.google_connections g
  join auth.users u on u.id = g.user_id
  join public.allowed_users a on a.email = lower(u.email)
  left join public.settings s on s.user_id = g.user_id;
$$;
revoke all on function public.svc_people() from public, anon, authenticated;

-- Hourly timer, now per person (each in their own timezone). Same schedule as before.
create or replace function public.svc_cron_hourly() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  p record;
  local_ts timestamp;
  h int;
  dow int;
  body jsonb;
  done text := '';
begin
  if extract(hour from now() at time zone 'Asia/Dhaka') = 3 then
    perform public.svc_cleanup();
    done := 'cleanup ';
  end if;
  for p in select * from public.svc_people() loop
    local_ts := now() at time zone p.tz;
    h := extract(hour from local_ts);
    dow := extract(dow from local_ts);  -- 0 = Sunday
    body := jsonb_build_object('user_id', p.user_id);
    if h = 7 then
      perform public.svc_call_function('brief', body || '{"kind":"daily"}');
      done := done || 'brief ';
    end if;
    if dow = 0 and h = 8 then
      perform public.svc_call_function('socials', body || '{"op":"ideas"}');
      done := done || 'ideas ';
    end if;
    if h = 9 or (p.backlog and h between 7 and 23) then
      perform public.svc_call_function('money', body);
      done := done || 'money ';
    end if;
    if dow = 0 and h = 19 then
      perform public.svc_call_function('brief', body || '{"kind":"weekly"}');
      done := done || 'weekly ';
    end if;
  end loop;
  return nullif(trim(done), '');
end $$;
revoke all on function public.svc_cron_hourly() from public, anon, authenticated;

-- 30-minute inbox check, per person, skipping each person's quiet hours (00:01–06:29 local).
create or replace function public.svc_cron_inbox_scan() returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare
  p record;
  local_time time;
  n bigint := 0;
begin
  for p in select * from public.svc_people() loop
    local_time := (now() at time zone p.tz)::time;
    if local_time > time '00:05' and local_time < time '06:25' then
      continue;
    end if;
    perform public.svc_call_function('inbox-scan', jsonb_build_object('user_id', p.user_id));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.svc_cron_inbox_scan() from public, anon, authenticated;

-- Older inbox rows kept Gmail's HTML-escaped previews ("I&#39;ll"): clean them once.
update public.email_triage set snippet =
  replace(replace(replace(replace(replace(replace(snippet, '&#39;', ''''), '&quot;', '"'), '&lt;', '<'), '&gt;', '>'), '&nbsp;', ' '), '&amp;', '&')
where snippet like '%&%;%';
