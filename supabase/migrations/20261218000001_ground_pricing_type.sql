-- =====================================================================
-- NSL - Ground Free (Public) vs Paid (Private/Owned) Support
-- =====================================================================

ALTER TABLE public.grounds
  ADD COLUMN IF NOT EXISTS is_paid boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ownership_type text NOT NULL DEFAULT 'public'
    CHECK (ownership_type IN ('public', 'private')),
  ADD COLUMN IF NOT EXISTS hourly_rate_npr integer
    CHECK (hourly_rate_npr IS NULL OR (hourly_rate_npr >= 0 AND hourly_rate_npr <= 100000));

GRANT SELECT (is_paid, ownership_type, hourly_rate_npr) ON public.grounds TO authenticated;
GRANT INSERT (is_paid, ownership_type, hourly_rate_npr) ON public.grounds TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_ground_pricing(
  p_ground_id uuid,
  p_is_paid boolean,
  p_ownership_type text DEFAULT NULL,
  p_hourly_rate_npr integer DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_admin();
  v_is_paid boolean := coalesce(p_is_paid, false);
  v_ownership text := coalesce(nullif(trim(p_ownership_type), ''), CASE WHEN v_is_paid THEN 'private' ELSE 'public' END);
  v_rate integer := CASE WHEN v_is_paid THEN p_hourly_rate_npr ELSE NULL END;
BEGIN
  IF v_ownership NOT IN ('public', 'private') THEN
    PERFORM private.fail('invalid_ownership_type', 400);
  END IF;
  IF v_rate IS NOT NULL AND (v_rate < 0 OR v_rate > 100000) THEN
    PERFORM private.fail('invalid_hourly_rate', 400);
  END IF;

  UPDATE public.grounds
     SET is_paid = v_is_paid,
         ownership_type = v_ownership,
         hourly_rate_npr = v_rate
   WHERE id = p_ground_id;

  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  PERFORM private.audit(
    'ground_pricing_update',
    'ground',
    p_ground_id::text,
    jsonb_build_object('is_paid', v_is_paid, 'ownership_type', v_ownership, 'hourly_rate_npr', v_rate)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_ground_pricing(uuid, boolean, text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_ground_pricing(uuid, boolean, text, integer) TO authenticated;
