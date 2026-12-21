-- Admin console: list ground-ownership claims for review.
-- There was no RPC exposing pending claims to a platform admin (only the claimant's own
-- list_my_ownership_claims), so the admin approve/reject UI had no data source.
-- This mirrors the existing admin_list_reports pattern: require_admin(), paginated, joins
-- ground + claimant display names. Forward-only, SECURITY DEFINER, search_path pinned.

CREATE OR REPLACE FUNCTION public.admin_list_ground_ownership_claims(
  p_status text DEFAULT 'pending',
  p_limit int DEFAULT 50,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  ground_id uuid,
  ground_name text,
  claimant_id uuid,
  claimant_name text,
  evidence_note text,
  status text,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz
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
      c.id,
      c.ground_id,
      g.name AS ground_name,
      c.claimant_id,
      p.display_name AS claimant_name,
      c.evidence_note,
      c.status,
      c.review_note,
      c.reviewed_at,
      c.created_at
    FROM public.ground_ownership_claims c
    JOIN public.grounds g ON g.id = c.ground_id
    LEFT JOIN public.profiles p ON p.id = c.claimant_id
    WHERE p_status IS NULL OR p_status = 'all' OR c.status = p_status
    ORDER BY c.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
    OFFSET LEAST(GREATEST(COALESCE(p_offset, 0), 0), 5000);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_ground_ownership_claims(text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_ground_ownership_claims(text, int, int) TO authenticated;
