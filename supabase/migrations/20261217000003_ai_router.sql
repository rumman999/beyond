-- AI router state: model config + limits, usage counters, cooldowns and a call log.
-- Only Edge Functions (service role) touch these; the app reads today's budget via ai_budget_today().

create table public.ai_models (
  id text primary key,                         -- our name, e.g. 'gemini-flash'
  provider text not null check (provider in ('gemini', 'groq', 'openrouter')),
  model text not null,                         -- the provider's model id
  quality_rank int,                            -- order in the quality tier (null = not used there)
  light_rank int,                              -- order in the light tier
  rpm int not null,                            -- requests per minute
  rpd int not null,                            -- requests per day
  tpm int,                                     -- tokens per minute (null = not limited)
  tpd int,                                     -- tokens per day
  reset_tz text not null default 'UTC',        -- timezone in which the daily quota resets
  max_tokens int not null default 1024,
  extra jsonb not null default '{}',           -- extra request fields, e.g. {"reasoning_effort":"low"}
  enabled boolean not null default true
);

create table public.ai_usage (
  model_id text not null references public.ai_models on delete cascade,
  day date not null,
  requests int not null default 0,
  tokens int not null default 0,
  primary key (model_id, day)
);

create table public.provider_status (
  model_id text primary key references public.ai_models on delete cascade,
  cooldown_until timestamptz,
  last_error text
);

create table public.ai_calls (
  id bigint generated always as identity primary key,
  model_id text not null,
  task text not null,
  ok boolean not null,
  http_status int,
  latency_ms int,
  prompt_tokens int,
  completion_tokens int,
  error text,
  created_at timestamptz not null default now()
);
create index ai_calls_model_time on public.ai_calls (model_id, created_at desc);

alter table public.ai_models enable row level security;
alter table public.ai_usage enable row level security;
alter table public.provider_status enable row level security;
alter table public.ai_calls enable row level security;
-- No policies: service role only.

-- Candidates for a tier, in order, with what is left of each limit right now.
create or replace function public.svc_ai_candidates(p_tier text)
returns table (
  id text, provider text, model text, max_tokens int, extra jsonb,
  rpm int, rpd int, tpm int, tpd int,
  requests_today int, tokens_today int, requests_last_minute int, tokens_last_minute int,
  cooldown_until timestamptz, reset_tz text
)
language sql stable security definer set search_path = public as $$
  select m.id, m.provider, m.model, m.max_tokens, m.extra,
         m.rpm, m.rpd, m.tpm, m.tpd,
         coalesce(u.requests, 0), coalesce(u.tokens, 0),
         (select count(*)::int from ai_calls c where c.model_id = m.id and c.created_at > now() - interval '60 seconds'),
         (select coalesce(sum(coalesce(c.prompt_tokens, 0) + coalesce(c.completion_tokens, 0)), 0)::int
            from ai_calls c where c.model_id = m.id and c.created_at > now() - interval '60 seconds'),
         s.cooldown_until, m.reset_tz
  from ai_models m
  left join ai_usage u on u.model_id = m.id and u.day = (now() at time zone m.reset_tz)::date
  left join provider_status s on s.model_id = m.id
  where m.enabled
    and case when p_tier = 'quality' then m.quality_rank is not null else m.light_rank is not null end
  order by case when p_tier = 'quality' then m.quality_rank else m.light_rank end;
$$;

-- Records one call: log row + daily counters + cooldown on failure.
create or replace function public.svc_ai_record(
  p_model text, p_task text, p_ok boolean, p_status int, p_latency int,
  p_prompt int, p_completion int, p_error text, p_cooldown_until timestamptz
) returns void
language plpgsql security definer set search_path = public as $$
declare v_tz text;
begin
  select reset_tz into v_tz from ai_models where id = p_model;
  insert into ai_calls (model_id, task, ok, http_status, latency_ms, prompt_tokens, completion_tokens, error)
  values (p_model, p_task, p_ok, p_status, p_latency, p_prompt, p_completion, left(p_error, 500));

  insert into ai_usage (model_id, day, requests, tokens)
  values (p_model, (now() at time zone coalesce(v_tz, 'UTC'))::date, 1, coalesce(p_prompt, 0) + coalesce(p_completion, 0))
  on conflict (model_id, day) do update
    set requests = ai_usage.requests + 1, tokens = ai_usage.tokens + excluded.tokens;

  if p_cooldown_until is not null then
    insert into provider_status (model_id, cooldown_until, last_error) values (p_model, p_cooldown_until, left(p_error, 500))
    on conflict (model_id) do update set cooldown_until = excluded.cooldown_until, last_error = excluded.last_error;
  end if;
end $$;

revoke all on function public.svc_ai_candidates(text) from public, anon, authenticated;
revoke all on function public.svc_ai_record(text, text, boolean, int, int, int, int, text, timestamptz) from public, anon, authenticated;
grant execute on function public.svc_ai_candidates(text) to service_role;
grant execute on function public.svc_ai_record(text, text, boolean, int, int, int, int, text, timestamptz) to service_role;

-- For the Settings screen: requests left today per model (no secrets, no content).
create or replace function public.ai_budget_today()
returns table (id text, provider text, rpd int, requests_today int, cooldown_until timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.provider, m.rpd, coalesce(u.requests, 0), s.cooldown_until
  from ai_models m
  left join ai_usage u on u.model_id = m.id and u.day = (now() at time zone m.reset_tz)::date
  left join provider_status s on s.model_id = m.id
  where m.enabled and public.is_allowed()
  order by coalesce(m.quality_rank, 99), coalesce(m.light_rank, 99);
$$;
revoke all on function public.ai_budget_today() from public, anon;
grant execute on function public.ai_budget_today() to authenticated;

-- Free-tier limits as measured/reported on 2026-12-17. Verify in each console and edit here.
-- Groq: 100 requests/day and 8k tokens/min per model (read from Groq's response headers).
-- Gemini: free quota is per Google Cloud project and resets at midnight Pacific time.
-- OpenRouter: 50 free requests/day for the whole account, 20/min.
insert into public.ai_models (id, provider, model, quality_rank, light_rank, rpm, rpd, tpm, tpd, reset_tz, max_tokens, extra) values
  ('gemini-flash',      'gemini',     'gemini-flash-latest',          1, null,  5,   20, 250000, null, 'America/Los_Angeles', 1500, '{}'),
  ('groq-oss-120b',     'groq',       'openai/gpt-oss-120b',          2,    3, 30,  100,   8000, null, 'UTC', 2500, '{"reasoning_effort":"low"}'),
  ('gemini-flash-lite', 'gemini',     'gemini-flash-lite-latest',     3,    1, 15,  500, 250000, null, 'America/Los_Angeles', 1500, '{}'),
  ('groq-oss-20b',      'groq',       'openai/gpt-oss-20b',        null,    2, 30,  100,   8000, null, 'UTC', 2000, '{"reasoning_effort":"low"}'),
  ('openrouter-gemma',  'openrouter', 'google/gemma-4-31b-it:free',   4,    4, 20,   50,   null, null, 'UTC', 1500, '{}'),
  -- OpenRouter's 50/day is shared across all free models, so this is a backup model, not extra quota.
  ('openrouter-glm',    'openrouter', 'z-ai/glm-5.3:free',            5,    5, 20,   50,   null, null, 'UTC', 1500, '{}')
on conflict (id) do nothing;
