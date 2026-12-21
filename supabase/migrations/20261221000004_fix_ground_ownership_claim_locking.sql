
-- ============================================================
-- NSL: Fix ground ownership claim locking order
-- Migration: 20261221000004
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_review_ground_ownership_claim(
  p_claim_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := private.require_admin();
  v_ground_id uuid;
  v_claim public.ground_ownership_claims%rowtype;
  v_next text;
  v_ground_name text;
  v_current_owner uuid;
BEGIN
  IF p_claim_id IS NULL
     OR p_decision IS NULL
     OR p_decision NOT IN ('approve', 'reject') THEN
    PERFORM private.fail('validation', 400);
  END IF;

  -- Read ground_id without locking the claim.
  SELECT ground_id
  INTO v_ground_id
  FROM public.ground_ownership_claims
  WHERE id = p_claim_id;

  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  -- Lock order: ground first.
  SELECT name, owner_id
  INTO v_ground_name, v_current_owner
  FROM public.grounds
  WHERE id = v_ground_id
  FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  -- Lock claim after ground.
  SELECT *
  INTO v_claim
  FROM public.ground_ownership_claims
  WHERE id = p_claim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  IF v_claim.ground_id IS DISTINCT FROM v_ground_id
     OR v_claim.status <> 'pending' THEN
    PERFORM private.fail('conflict', 409);
  END IF;

  v_next := CASE
    WHEN p_decision = 'approve' THEN 'approved'
    ELSE 'rejected'
  END;

  IF v_next = 'approved' THEN
    IF v_current_owner IS NOT NULL THEN
      PERFORM private.fail('conflict', 409);
    END IF;

    UPDATE public.grounds
    SET owner_id = v_claim.claimant_id
    WHERE id = v_claim.ground_id
      AND owner_id IS NULL;

    IF NOT FOUND THEN
      PERFORM private.fail('conflict', 409);
    END IF;
  END IF;

  UPDATE public.ground_ownership_claims
  SET status = v_next,
      reviewed_by = v_admin,
      review_note = NULLIF(btrim(p_reason), ''),
      reviewed_at = now()
  WHERE id = p_claim_id;

  IF v_next = 'approved' THEN
    -- Reject competing pending claims for this ground.
    UPDATE public.ground_ownership_claims
    SET status = 'rejected',
        reviewed_by = v_admin,
        review_note = 'Another ownership claim was approved.',
        reviewed_at = now()
    WHERE ground_id = v_claim.ground_id
      AND id <> p_claim_id
      AND status = 'pending';
  END IF;

  PERFORM private.notify(
    v_claim.claimant_id,
    'ground_ownership_' || v_next,
    'Ground ownership claim ' || v_next,
    'Your ownership claim for '
      || COALESCE(v_ground_name, 'the ground')
      || ' was ' || v_next || '.',
    jsonb_build_object(
      'claim_id', p_claim_id,
      'ground_id', v_claim.ground_id,
      'status', v_next
    )
  );

  PERFORM private.audit(
    'ground_ownership_claim_' || p_decision,
    'ground_ownership_claim',
    p_claim_id::text,
    jsonb_build_object(
      'ground_id', v_claim.ground_id,
      'claimant_id', v_claim.claimant_id
    )
  );

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION
  public.admin_review_ground_ownership_claim(uuid, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.admin_review_ground_ownership_claim(uuid, text, text)
TO authenticated;





CREATE OR REPLACE FUNCTION public.request_ground_ownership_claim(
  p_ground_id uuid,
  p_evidence_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_owner uuid;
  v_claim_id uuid;
BEGIN
  IF p_ground_id IS NULL THEN
    PERFORM private.fail('validation', 400);
  END IF;

  PERFORM private.rate_limit(
    'request_ground_ownership_claim',
    5,
    interval '1 day'
  );

  -- Lock ground before checking ownership and inserting claim.
  SELECT owner_id
  INTO v_owner
  FROM public.grounds
  WHERE id = p_ground_id
  FOR SHARE;

  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  IF v_owner IS NOT NULL THEN
    PERFORM private.fail('conflict', 409);
  END IF;

  BEGIN
    INSERT INTO public.ground_ownership_claims (
      ground_id,
      claimant_id,
      evidence_note,
      status
    )
    VALUES (
      p_ground_id,
      v_uid,
      NULLIF(btrim(p_evidence_note), ''),
      'pending'
    )
    RETURNING id INTO v_claim_id;

  EXCEPTION WHEN unique_violation THEN
    PERFORM private.fail('conflict', 409);
  END;

  PERFORM private.audit(
    'ground_ownership_claim_create',
    'ground_ownership_claim',
    v_claim_id::text,
    jsonb_build_object('ground_id', p_ground_id)
  );

  RETURN v_claim_id;
END;
$$;