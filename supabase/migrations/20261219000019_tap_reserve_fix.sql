-- Fix: the variable "strong" clashed with ai_budget_rows.strong when the AI reserve was reached.

-- Takes one tap if allowed. Returns {ok, reason: limit|wait|reserve, left, limit, retry_in, until}.
create or replace function public.svc_take_tap(p_user uuid, p_feature text, p_day date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := (select tap_limits -> p_feature from app_config limit 1);
  lim int := coalesce((cfg ->> 'day')::int, 20);
  gap int := coalesce((cfg ->> 'gap')::int, 0);
  is_strong boolean := coalesce((cfg ->> 'strong')::boolean, false);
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
  if is_strong and public.svc_ai_strong_left() <= reserve then
    return jsonb_build_object('ok', false, 'reason', 'reserve', 'left', lim - row_.count, 'limit', lim,
      'until', (select min(b.resets_at) from ai_budget_rows b where b.strong));
  end if;
  update public.tap_usage set count = count + 1, last_at = now()
    where user_id = p_user and feature = p_feature and day = p_day;
  return jsonb_build_object('ok', true, 'left', lim - row_.count - 1, 'limit', lim);
end $$;
