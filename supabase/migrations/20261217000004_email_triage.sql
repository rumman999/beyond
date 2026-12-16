-- Inbox triage: one row per Gmail thread that might need a reply.
-- Lets scans be repeated safely (a thread is only re-judged when a new message arrives).

create table public.email_triage (
  thread_id text primary key,
  user_id uuid not null references auth.users on delete cascade,
  last_message_id text not null,
  from_name text not null,
  from_email text not null,
  subject text not null,
  snippet text not null default '',
  received_at timestamptz not null,
  needs_reply boolean,              -- null = not judged yet (AI was resting)
  priority int check (priority between 1 and 3),  -- 1 = most urgent
  reason text,
  status text not null default 'open' check (status in ('open', 'drafted', 'done', 'dismissed')),
  action_id uuid references public.actions on delete set null,
  updated_at timestamptz not null default now()
);
create index email_triage_open on public.email_triage (user_id, status, needs_reply, priority, received_at desc);

alter table public.email_triage enable row level security;
create policy owner_read on public.email_triage for select to authenticated
  using (user_id = auth.uid() and public.is_allowed());
-- Writes come from Edge Functions only.

-- Where a draft came from: the daily auto-draft budget only counts 'auto'.
alter table public.actions add column origin text not null default 'auto'
  check (origin in ('auto', 'tap', 'command'));
alter table public.actions add column edited boolean not null default false;

-- History shows whether the user changed the draft before sending.
create or replace view public.history with (security_invoker = true) as
  select id, type, status, title, model, decided_at, edited
  from public.actions where status <> 'pending';

-- Actions are now decided only through the actions-decide Edge Function.
revoke update on public.actions from authenticated;
