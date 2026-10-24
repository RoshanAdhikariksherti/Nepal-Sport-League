-- =====================================================================
-- NSL - 0008 Hardening: function privileges, storage, realtime
-- =====================================================================
revoke create on schema public from public;

-- every function in public: nobody by default, then an explicit allow-list
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname not in ('run_maintenance', 'public_team_card', 'public_player_card') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname in ('public_team_card', 'public_player_card') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end $$;

-- helpers used inside storage policies
grant execute on function private.try_uuid(text) to authenticated, service_role;
grant execute on function private.like_escape(text) to authenticated, service_role;  -- used by SECURITY INVOKER search functions

-- ---------------- storage ----------------
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
    ('avatars',    'avatars',    false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
    ('team-logos', 'team-logos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  -- avatars: <user_id>/<file>
  create policy avatars_read on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and private.can_see_profile(private.try_uuid((storage.foldername(name))[1])));
  create policy avatars_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  create policy avatars_update on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy avatars_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

  -- team logos: <team_id>/<file>, captain only
  create policy logos_read on storage.objects for select to authenticated
    using (bucket_id = 'team-logos' and private.can_view_team(private.try_uuid((storage.foldername(name))[1])));
  create policy logos_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid())
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  create policy logos_update on storage.objects for update to authenticated
    using (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()))
    with check (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()));
  create policy logos_delete on storage.objects for delete to authenticated
    using (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()));
end $$;

-- ---------------- realtime (RLS still filters every event) ----------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['messages', 'notifications', 'matches', 'match_results', 'challenge_requests'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
