-- Admin console: read-only audit log viewer (NSL 241 Audit Logging).
-- private.audit_log is insert-only and revoked from all client roles, so the platform
-- admin UI has no way to inspect the trail written by every audited admin RPC.
-- This mirrors admin_list_ground_ownership_claims: require_admin() guard, paginated,
-- SECURITY DEFINER, search_path pinned. Read-only — no writes to the log.
-- STATUS: NOT YET APPLIED to the hosted project (awaiting user approval / Dashboard SQL).

CREATE OR REPLACE FUNCTION public.admin_list_audit_logs(
  p_action text DEFAULT NULL,
  p_entity text DEFAULT NULL,
  p_limit int DEFAULT 50,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  id bigint,
  at timestamptz,
  actor uuid,
  actor_name text,
  action text,
  entity text,
  entity_id text,
  meta jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := private.require_admin();
BEGIN
  RETURN QUERY
    SELECT
      l.id,
      l.at,
      l.actor,
      p.display_name AS actor_name,
      l.action,
      l.entity,
      l.entity_id,
      l.meta
    FROM private.audit_log l
    LEFT JOIN public.profiles p ON p.id = l.actor
    WHERE (p_action IS NULL OR p_action = '' OR l.action ILIKE '%' || p_action || '%')
      AND (p_entity IS NULL OR p_entity = '' OR l.entity ILIKE '%' || p_entity || '%')
    ORDER BY l.at DESC, l.id DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
    OFFSET LEAST(GREATEST(COALESCE(p_offset, 0), 0), 10000);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_audit_logs(text, text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_audit_logs(text, text, int, int) TO authenticated;

-- Verification (run after apply):
--   select action, count(*) from private.audit_log group by 1 order by 2 desc;
--   select * from public.admin_list_audit_logs(null, null, 10, 0);  -- as an admin session
-- Rollback:
--   drop function if exists public.admin_list_audit_logs(text, text, int, int);
