-- Tap limits: a generous daily allowance per button, a short gap between taps, and an AI reserve
-- that taps cannot use (kept for the morning brief, meeting prep and the weekly report).
-- Timer jobs never count against these. Change the numbers here, in app_config, without code changes.

alter table public.app_config add column if not exists tap_limits jsonb not null default '{
  "ideas":         {"day": 3,  "gap": 20,  "strong": true},
  "comment_reply": {"day": 30, "gap": 5,   "strong": true},
  "draft":         {"day": 40, "gap": 5,   "strong": true},
  "command":       {"day": 60, "gap": 3,   "strong": true},
  "voice":         {"day": 30, "gap": 3,   "strong": false},
  "log_ai":        {"day": 50, "gap": 0,   "strong": false},
  "brief_remake":  {"day": 3,  "gap": 60,  "strong": true},
  "weekly_remake": {"day": 3,  "gap": 60,  "strong": true},
  "inbox_check":   {"day": 10, "gap": 120, "strong": false},
  "money_check":   {"day": 6,  "gap": 120, "strong": false},
  "push_test":     {"day": 10, "gap": 10,  "strong": false}
}'::jsonb;
-- Strong-model calls kept back from taps (timer jobs may still use them).
alter table public.app_config add column if not exists tap_reserve int not null default 15;

create table if not exists public.tap_usage (
  user_id uuid not null references auth.users on delete cascade,
  feature text not null,
  day date not null,            -- local date in his timezone
  count int not null default 0,
  last_at timestamptz,
  primary key (user_id, feature, day)
);
alter table public.tap_usage enable row level security;
create policy owner_read on public.tap_usage for select to authenticated using (user_id = auth.uid() and public.is_allowed());
grant select on public.tap_usage to authenticated;
revoke all on public.tap_usage from anon;

-- Takes one tap if allowed. Returns {ok, reason: limit|wait|reserve, left, limit, retry_in, until}.
create or replace function public.svc_take_tap(p_user uuid, p_feature text, p_day date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := (select tap_limits -> p_feature from app_config limit 1);
  lim int := coalesce((cfg ->> 'day')::int, 20);
  gap int := coalesce((cfg ->> 'gap')::int, 0);
  strong boolean := coalesce((cfg ->> 'strong')::boolean, false);
  reserve int := coalesce((select tap_reserve from app_config limit 1), 15);
  row_ public.tap_usage;
  wait_s int;
begin
  delete from public.tap_usage where user_id = p_user and day < p_day - 30;  -- old counters
  insert into public.tap_usage (user_id, feature, day) values (p_user, p_feature, p_day) on conflict do nothing;
  select * into row_ from public.tap_usage where user_id = p_user and feature = p_feature and day = p_day for update;
  if row_.count >= lim then
    return jsonb_build_object('ok', false, 'reason', 'limit', 'left', 0, 'limit', lim);
  end if;
  if gap > 0 and row_.last_at is not null and row_.last_at > now() - make_interval(secs => gap) then
    wait_s := ceil(extract(epoch from (row_.last_at + make_interval(secs => gap) - now())))::int;
    return jsonb_build_object('ok', false, 'reason', 'wait', 'retry_in', greatest(wait_s, 1), 'left', lim - row_.count, 'limit', lim);
  end if;
  if strong and public.svc_ai_strong_left() <= reserve then
    return jsonb_build_object('ok', false, 'reason', 'reserve', 'left', lim - row_.count, 'limit', lim,
      'until', (select min(resets_at) from ai_budget_rows where strong));
  end if;
  update public.tap_usage set count = count + 1, last_at = now()
    where user_id = p_user and feature = p_feature and day = p_day;
  return jsonb_build_object('ok', true, 'left', lim - row_.count - 1, 'limit', lim);
end $$;

-- Gives a tap back when the work failed (an error is not his fault and should not cost him).
create or replace function public.svc_refund_tap(p_user uuid, p_feature text, p_day date) returns void
language sql security definer set search_path = public as $$
  update public.tap_usage set count = greatest(count - 1, 0), last_at = null
  where user_id = p_user and feature = p_feature and day = p_day;
$$;

revoke all on function public.svc_take_tap(uuid, text, date) from public, anon, authenticated;
revoke all on function public.svc_refund_tap(uuid, text, date) from public, anon, authenticated;
grant execute on function public.svc_take_tap(uuid, text, date) to service_role;
grant execute on function public.svc_refund_tap(uuid, text, date) to service_role;

-- For the app: today's allowance per button ({feature: {used, limit}}), and whether taps are in the reserve.
create or replace function public.tap_status(p_day date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_allowed() then return null; end if;
  return jsonb_build_object(
    'reserve_reached', public.svc_ai_strong_left() <= coalesce((select tap_reserve from app_config limit 1), 15),
    'features', (
      select jsonb_object_agg(k, jsonb_build_object(
        'limit', (v ->> 'day')::int,
        'strong', coalesce((v ->> 'strong')::boolean, false),
        'used', coalesce((select count from tap_usage t where t.user_id = auth.uid() and t.feature = k and t.day = p_day), 0)))
      from app_config, jsonb_each(tap_limits) as e(k, v)
    ));
end $$;
revoke all on function public.tap_status(date) from public, anon;
grant execute on function public.tap_status(date) to authenticated;
