-- Beyond core schema (Phase 1). Single-user app: every row belongs to auth.uid(),
-- and only the allowlisted email (app_config.allowed_email) may read or write anything.

create table public.app_config (
  id boolean primary key default true check (id),   -- single row
  allowed_email text not null
);
alter table public.app_config enable row level security;  -- no policies: service role only

create or replace function public.is_allowed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.app_config
    where lower(allowed_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create table public.settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  language text not null default 'en' check (language in ('en', 'bn', 'both')),
  timezone text not null default 'Asia/Dhaka',
  field_topics text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  type text not null check (type in ('email_reply', 'email_nudge', 'event_create', 'event_move')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'skipped', 'failed')),
  title text not null,
  payload jsonb not null,
  thread_id text,
  model text,                -- which AI model drafted it ("drafted by" tag)
  error text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index actions_user_status on public.actions (user_id, status, created_at desc);

-- History = everything decided (PDF §1 "a history of everything that was sent")
create view public.history with (security_invoker = true) as
  select id, type, status, title, model, decided_at
  from public.actions where status <> 'pending';

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

-- Owner-only + allowlist policies
do $$
declare t text;
begin
  foreach t in array array['settings', 'actions', 'push_subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy owner_all on public.%I for all to authenticated
         using (user_id = auth.uid() and public.is_allowed())
         with check (user_id = auth.uid() and public.is_allowed())', t);
  end loop;
end $$;

-- Approving/sending is NOT done from the client: status changes to sent go through
-- the actions-approve Edge Function (service role). Clients may only skip.
revoke update on public.actions from authenticated;
grant update (status, decided_at) on public.actions to authenticated;
