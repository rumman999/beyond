-- New Supabase projects don't grant table access to the API roles by default.
-- Give the signed-in user only what the app needs; RLS still limits every row to the owner.
-- Writes to actions, email_triage and google_connections happen only in Edge Functions (service role).

grant usage on schema public to authenticated;

grant select on public.actions to authenticated;
grant select on public.history to authenticated;
grant select on public.email_triage to authenticated;
grant select on public.google_connections to authenticated;
grant select, insert, update on public.settings to authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;

-- The anonymous role gets nothing.
revoke all on public.actions, public.history, public.email_triage, public.google_connections,
  public.settings, public.push_subscriptions, public.app_config, public.ai_models, public.ai_usage,
  public.provider_status, public.ai_calls from anon;
