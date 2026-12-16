-- Phase 6: Money (PDF §5). Receipts from Gmail are filed to Drive, renewals are spotted by rules,
-- and the month's spending is summed in the app. Written by the money function (service role).

create table public.receipts (
  message_id text primary key,
  user_id uuid not null references auth.users on delete cascade,
  thread_id text,
  status text not null default 'processing'
    check (status in ('processing', 'filed', 'recorded', 'ignored', 'failed')),
  -- filed = copy in Drive; recorded = counted but not uploaded (too large or Drive error)
  vendor text,
  vendor_key text,                 -- sender's domain, e.g. netflix.com (groups receipts per vendor)
  amount numeric,
  currency text,                   -- BDT, USD, EUR, GBP, INR
  paid_on date,                    -- local date of the email
  subject text,
  renews_on date,                  -- "will renew on 5 Jan" in the email
  drive_file_id text,
  drive_link text,
  source text check (source in ('rule', 'ai')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index receipts_month on public.receipts (user_id, status, paid_on desc);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  vendor_key text not null,
  vendor text not null,
  amount numeric,
  currency text,
  cadence text not null default 'monthly' check (cadence in ('monthly', 'yearly', 'other')),
  last_paid date,
  next_due date,
  source text not null default 'manual' check (source in ('pattern', 'notice', 'manual')),
  status text not null default 'active' check (status in ('active', 'dismissed')),
  alerted_for date,                -- next_due that already got its 3-day alert
  updated_at timestamptz not null default now(),
  unique (user_id, vendor_key)
);

-- Drive folder ids by path ("Beyond/Receipts/2026-12"), so folders are created once.
create table public.drive_folders (
  user_id uuid not null references auth.users on delete cascade,
  path text not null,
  folder_id text not null,
  primary key (user_id, path)
);

alter table public.settings add column if not exists receipts_backfill_done boolean not null default false;
alter table public.settings add column if not exists receipts_checked_at timestamptz;

alter table public.receipts enable row level security;
alter table public.subscriptions enable row level security;
alter table public.drive_folders enable row level security;  -- no policies: service role only

create policy owner_read on public.receipts for select to authenticated using (user_id = auth.uid() and public.is_allowed());
create policy owner_hide on public.receipts for update to authenticated
  using (user_id = auth.uid() and public.is_allowed()) with check (user_id = auth.uid() and public.is_allowed());
create policy owner_all on public.subscriptions for all to authenticated
  using (user_id = auth.uid() and public.is_allowed()) with check (user_id = auth.uid() and public.is_allowed());

grant select on public.receipts to authenticated;
grant update (status) on public.receipts to authenticated;   -- "Not a receipt" hides it
grant select, insert, update, delete on public.subscriptions to authenticated;
revoke all on public.receipts, public.subscriptions, public.drive_folders from anon;

-- 09:00: file new receipts and send renewal alerts. While the first 90-day look-back is still
-- running, it also runs every hour so the backlog clears in a few hours.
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
