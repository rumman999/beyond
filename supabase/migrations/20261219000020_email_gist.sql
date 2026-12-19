-- One-sentence gist of each email that needs a reply, written in the same AI call that sorts the inbox.
alter table public.email_triage add column if not exists gist text;
