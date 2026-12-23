-- =============================================================================
-- DRAFT — NOT APPLIED / NOT PUSHED
-- Audit gap: G-03 (P0) — live unread counts broken (realtime reverse-gap)
-- =============================================================================
-- Problem:
--   src/hooks/use-unread-counts.ts:131 subscribes to UPDATE events on
--   public.conversation_members (last_read_at read-state) to update unread
--   counters live, but conversation_members was never added to the
--   supabase_realtime publication. Result: postgres_changes events never fire,
--   so cross-device live unread counts silently fall back to poll/refresh.
--
-- Fix:
--   Add public.conversation_members to the supabase_realtime publication.
--
-- Notes:
--   * Idempotent: ALTER PUBLICATION ... ADD TABLE has no native IF NOT EXISTS,
--     so we guard on pg_publication_tables (same pattern as
--     20261218000012_realtime_publication_gaps.sql).
--   * conversation_members has a composite PRIMARY KEY (conversation_id, user_id)
--     and the client only subscribes to UPDATE (needs the NEW record), so the
--     default REPLICA IDENTITY is sufficient — no `ALTER TABLE ... REPLICA
--     IDENTITY FULL` required. (If DELETE events are ever subscribed, revisit.)
--   * No RLS/policy change: Supabase Realtime enforces the existing SELECT
--     policies (convm_read, 20260101000004_rls.sql:149) per subscriber.
--
-- How to apply (ONLY after explicit approval — hosted history is out-of-order,
-- do NOT run a blanket `supabase db push`):
--   supabase db query --remote --yes --file <this.sql>
--   then insert only this version's row into supabase_migrations.schema_migrations
--   (or promote into supabase/migrations/ with the next forward-only migration).
--
-- Verify after apply:
--   select tablename from pg_publication_tables
--    where pubname = 'supabase_realtime' and schemaname = 'public'
--      and tablename = 'conversation_members';   -- expect 1 row
--
-- Rollback:
--   alter publication supabase_realtime drop table public.conversation_members;
-- =============================================================================

do $$
begin
  -- Guard: publication must exist (it does on Supabase-hosted projects).
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  -- Guard: add only if not already present (idempotent).
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversation_members'
  ) then
    execute format('alter publication supabase_realtime add table public.%I', 'conversation_members');
  end if;
end;
$$;
