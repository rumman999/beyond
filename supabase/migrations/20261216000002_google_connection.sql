-- Google connection: the refresh token lives encrypted in Supabase Vault.
-- Only the service role (Edge Functions) can store or read it; the app only sees status.

create extension if not exists supabase_vault with schema vault;

create table public.google_connections (
  user_id uuid primary key references auth.users on delete cascade,
  google_email text not null,
  scopes text[] not null default '{}',
  vault_secret_id uuid not null,
  connected_at timestamptz not null default now(),
  last_ok_at timestamptz,
  last_error text
);
alter table public.google_connections enable row level security;
create policy owner_read on public.google_connections for select to authenticated
  using (user_id = auth.uid() and public.is_allowed());
-- No insert/update/delete policies: writes happen only through store_google_token().


create or replace function public.svc_store_google_token(
  p_user uuid, p_email text, p_scopes text[], p_refresh_token text
) returns void
language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  select vault_secret_id into v_id from public.google_connections where user_id = p_user;
  if v_id is null then
    v_id := vault.create_secret(p_refresh_token, 'google_refresh_' || p_user::text, 'Beyond Google refresh token');
  else
    perform vault.update_secret(v_id, p_refresh_token);
  end if;
  insert into public.google_connections (user_id, google_email, scopes, vault_secret_id, connected_at, last_ok_at, last_error)
  values (p_user, p_email, p_scopes, v_id, now(), now(), null)
  on conflict (user_id) do update set
    google_email = excluded.google_email, scopes = excluded.scopes,
    vault_secret_id = excluded.vault_secret_id, connected_at = now(), last_ok_at = now(), last_error = null;
end $$;

create or replace function public.svc_get_google_token(p_user uuid) returns text
language sql security definer set search_path = public, vault as $$
  select ds.decrypted_secret
  from public.google_connections gc
  join vault.decrypted_secrets ds on ds.id = gc.vault_secret_id
  where gc.user_id = p_user;
$$;

revoke all on function public.svc_store_google_token(uuid, text, text[], text) from public, anon, authenticated;
revoke all on function public.svc_get_google_token(uuid) from public, anon, authenticated;
grant execute on function public.svc_store_google_token(uuid, text, text[], text) to service_role;
grant execute on function public.svc_get_google_token(uuid) to service_role;

-- Settings row is created on first visit by the app (default values).
