-- AI budget: a reserve-based limit for automatic drafts and a budget summary for Settings.
-- Automatic drafts continue while the strong models (best writers) have more than
-- app_config.draft_reserve requests left today; the reserve is kept for briefs and meeting prep.

alter table public.ai_models add column if not exists strong boolean not null default false;
alter table public.ai_models add column if not exists label text;
update public.ai_models set strong = id in ('gemini-flash', 'groq-oss-120b');
update public.ai_models set label = case id
  when 'gemini-flash' then 'Gemini Flash'
  when 'groq-oss-120b' then 'Groq 120B'
  when 'gemini-flash-lite' then 'Gemini Flash-Lite'
  when 'groq-oss-20b' then 'Groq 20B'
  when 'openrouter-gemma' then 'OpenRouter Gemma'
  when 'openrouter-glm' then 'OpenRouter GLM'
  else id end;

alter table public.app_config add column if not exists draft_reserve int not null default 25;

-- Requests the router may still use today (90% of each daily limit), per model.
create or replace view public.ai_budget_rows with (security_invoker = true) as
  select m.id, coalesce(m.label, m.id) as label, m.provider, m.strong,
         m.quality_rank, m.light_rank,
         floor(m.rpd * 0.9)::int as usable,
         coalesce(u.requests, 0) as used,
         greatest(floor(m.rpd * 0.9)::int - coalesce(u.requests, 0), 0) as left_today,
         case when s.cooldown_until > now() then s.cooldown_until end as resting_until,
         ((date_trunc('day', now() at time zone m.reset_tz) + interval '1 day') at time zone m.reset_tz) as resets_at
  from public.ai_models m
  left join public.ai_usage u on u.model_id = m.id and u.day = (now() at time zone m.reset_tz)::date
  left join public.provider_status s on s.model_id = m.id
  where m.enabled;
revoke all on public.ai_budget_rows from public, anon, authenticated;

-- For inbox-scan: strong requests left right now (models resting this minute don't count).
create or replace function public.svc_ai_strong_left() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(left_today), 0)::int from ai_budget_rows where strong and resting_until is null;
$$;
revoke all on function public.svc_ai_strong_left() from public, anon, authenticated;
grant execute on function public.svc_ai_strong_left() to service_role;

-- For the Settings screen. p_day_start = midnight in the user's timezone (from the app).
create or replace function public.ai_budget(p_day_start timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  result jsonb;
begin
  if not public.is_allowed() then
    return null;
  end if;
  select jsonb_build_object(
    'reserve', (select draft_reserve from app_config limit 1),
    'strong_left', (select coalesce(sum(left_today), 0) from ai_budget_rows where strong),
    'strong_usable', (select coalesce(sum(usable), 0) from ai_budget_rows where strong),
    'next_strong_reset', (select min(resets_at) from ai_budget_rows where strong),
    'drafts_today', (select count(*) from actions where user_id = auth.uid() and type = 'email_reply' and created_at >= p_day_start),
    'auto_drafts_today', (select count(*) from actions where user_id = auth.uid() and type = 'email_reply' and origin = 'auto' and created_at >= p_day_start),
    'models', (select coalesce(jsonb_agg(jsonb_build_object(
        'label', label, 'strong', strong, 'used', used, 'usable', usable,
        'resting_until', resting_until, 'resets_at', resets_at)
        order by coalesce(quality_rank, 99), coalesce(light_rank, 99)), '[]'::jsonb) from ai_budget_rows)
  ) into result;
  return result;
end $$;
revoke all on function public.ai_budget(timestamptz) from public, anon;
grant execute on function public.ai_budget(timestamptz) to authenticated;
