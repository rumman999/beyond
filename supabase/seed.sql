-- Dev seed. At handover, set this to the boss's email instead (see HANDOVER.md).
insert into public.app_config (allowed_email) values ('REPLACE_WITH_ALLOWED_EMAIL')
on conflict (id) do update set allowed_email = excluded.allowed_email;
