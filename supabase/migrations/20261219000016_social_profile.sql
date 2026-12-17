-- Socials personalisation: who he is, what he posts about, his past posts, and why he passes on an idea.

-- { about, pillars[], avoid, examples[] } edited on /social-profile. social_voice and social_platforms stay as they are.
alter table public.settings add column if not exists social_profile jsonb not null default '{}'::jsonb;

-- Which of his topics an idea belongs to, and the reason he gave for "Not for me".
alter table public.content_ideas add column if not exists pillar text;
alter table public.content_ideas add column if not exists feedback text
  check (feedback in ('too_personal', 'off_topic', 'too_salesy', 'not_my_voice'));

grant update (status, feedback) on public.content_ideas to authenticated;
