-- Phase 3: follow-ups and meeting prep (PDF §3).
-- Both are filled by the 30-minute check (inbox-scan, service role); the app only reads them.

-- One row per sent thread that is waiting for an answer.
create table public.followups (
  thread_id text primary key,
  user_id uuid not null references auth.users on delete cascade,
  last_message_id text not null,   -- my latest message; a new message resets the row
  to_name text not null,
  to_email text not null,
  subject text not null,
  snippet text not null default '',
  sent_at timestamptz not null,
  expects_reply boolean,           -- null = not judged yet (AI was resting)
  status text not null default 'open'
    check (status in ('open', 'drafted', 'nudged', 'replied', 'dismissed', 'expired')),
  action_id uuid references public.actions on delete set null,
  updated_at timestamptz not null default now()
);
create index followups_open on public.followups (user_id, status, sent_at);

-- One prep note per upcoming meeting with people from outside.
create table public.meeting_preps (
  user_id uuid not null references auth.users on delete cascade,
  event_id text not null,
  summary text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  location text,
  link text,                        -- Google Calendar link
  people jsonb not null default '[]', -- [{name, email, last_at, last_subject, last_dir: 'from'|'to'}]
  about text,                       -- null = AI note not written yet
  goals text[] not null default '{}',
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
create index meeting_preps_start on public.meeting_preps (user_id, start_at);

alter table public.followups enable row level security;
alter table public.meeting_preps enable row level security;
create policy owner_read on public.followups for select to authenticated
  using (user_id = auth.uid() and public.is_allowed());
create policy owner_read on public.meeting_preps for select to authenticated
  using (user_id = auth.uid() and public.is_allowed());

grant select on public.followups, public.meeting_preps to authenticated;
revoke all on public.followups, public.meeting_preps from anon;
