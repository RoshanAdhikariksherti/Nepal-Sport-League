-- =============================================================================
-- NSL performance hardening for large datasets
--
-- Purpose: keep every list/search query fast once the league holds thousands of
-- teams, players, messages and bookings. All statements are additive and
-- idempotent, so this migration is safe to re-run.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Text search indexes (ILIKE '%term%')
--
-- search_players / search_teams / the global search screen filter with an
-- unanchored ILIKE. Without a trigram index PostgreSQL runs a sequential scan
-- over the whole table for every keystroke.
-- -----------------------------------------------------------------------------
do $$
declare
  trgm_schema text;
begin
  -- Install where the platform allows it. Supabase projects ship pg_trgm in the
  -- `extensions` schema; a plain local Postgres installs it in `public`.
  begin
    create extension if not exists pg_trgm;
  exception when others then
    raise notice 'pg_trgm could not be created; trigram indexes will be skipped';
  end;

  select n.nspname into trgm_schema
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm';

  if trgm_schema is not null then
    execute format('create index if not exists teams_name_trgm on public.teams using gin (name %I.gin_trgm_ops) where status = ''active''', trgm_schema);
    execute format('create index if not exists profiles_display_name_trgm on public.profiles using gin (display_name %I.gin_trgm_ops)', trgm_schema);
    execute format('create index if not exists grounds_name_trgm on public.grounds using gin (name %I.gin_trgm_ops)', trgm_schema);
    execute format('create index if not exists challenges_ground_name_trgm on public.challenges using gin (ground_name %I.gin_trgm_ops)', trgm_schema);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Message history paging
--
-- The chat now opens on the newest page and loads older pages by id. The
-- existing (conversation_id, id desc) index covers that, but the unread counter
-- in list_my_chats filters by created_at > last_read_at, which the id index
-- cannot serve.
-- -----------------------------------------------------------------------------
create index if not exists messages_conv_created
  on public.messages (conversation_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 3. Unread notification badge
--
-- The home screen counts unread notifications on every focus. A partial index
-- keeps that count proportional to unread rows instead of the whole history.
-- -----------------------------------------------------------------------------
create index if not exists notifications_unread
  on public.notifications (user_id)
  where read_at is null;

-- -----------------------------------------------------------------------------
-- 4. Invitation ownership
--
-- The invitation delivery edge function can only prove ownership if the row
-- records who created it. Nullable + backfill keeps existing rows working.
-- -----------------------------------------------------------------------------
alter table public.invitation_codes
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

create index if not exists invitation_codes_created_by
  on public.invitation_codes (created_by, created_at desc);

-- Existing rows have no owner. The insert policy accepts both shapes so an
-- older app build keeps working; new rows are stamped with the caller.
drop policy if exists invitation_codes_insert on public.invitation_codes;
create policy invitation_codes_insert on public.invitation_codes
  for insert to authenticated
  with check (auth.uid() is not null and (created_by is null or created_by = auth.uid()));

-- -----------------------------------------------------------------------------
-- 5. Delivery de-duplication
--
-- send-invitation-code sets delivered_at after a successful WhatsApp send. The
-- partial index keeps the "already delivered?" lookup cheap.
-- -----------------------------------------------------------------------------
create index if not exists invitation_codes_undelivered
  on public.invitation_codes (code)
  where delivered_at is null;

notify pgrst, 'reload schema';
