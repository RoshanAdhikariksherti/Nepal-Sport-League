-- =====================================================================
-- NSL: My Following List RPC + Ground Owner Portal / Booking Calendar
--   1. list_my_following() — players & teams the current user follows
--   2. grounds.owner_id + verification_requested_at
--   3. ground_bookings.status extended to ('pending','confirmed','rejected','cancelled')
--   4. Owner portal RPCs:
--      - list_my_owned_grounds()
--      - claim_ground_ownership(p_ground_id)
--      - owner_update_ground_pricing(p_ground_id, p_is_paid, p_ownership_type, p_hourly_rate_npr)
--      - owner_request_ground_verification(p_ground_id)
--      - list_owner_ground_bookings(p_ground_id, p_status)
--      - owner_decide_ground_booking(p_booking_id, p_decision, p_reason)
-- Forward-only. SECURITY DEFINER + search_path = '' + rate limiting + RLS.
-- =====================================================================

BEGIN;

-- =====================================================================
-- 1. MY FOLLOWING LIST RPC
-- =====================================================================
CREATE OR REPLACE FUNCTION public.list_my_following()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_players jsonb;
  v_teams jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(row_to_json(p_row) ORDER BY p_row.followed_at DESC), '[]'::jsonb)
    INTO v_players
    FROM (
      SELECT
        p.id,
        COALESCE(p.display_name, 'Player') AS display_name,
        p.avatar_path,
        p.area,
        ps.rating_avg,
        ps.matches_played,
        uf.created_at AS followed_at
      FROM public.user_follows uf
      JOIN public.profiles p ON p.id = uf.following_id AND p.status = 'active'
      LEFT JOIN public.player_stats ps ON ps.user_id = p.id
      WHERE uf.follower_id = v_uid
    ) p_row;

  SELECT COALESCE(jsonb_agg(row_to_json(t_row) ORDER BY t_row.followed_at DESC), '[]'::jsonb)
    INTO v_teams
    FROM (
      SELECT
        t.id,
        t.name,
        t.logo_path,
        t.sport_id,
        t.home_area,
        t.skill,
        ts.rating_avg,
        ts.played,
        tf.created_at AS followed_at
      FROM public.team_follows tf
      JOIN public.teams t ON t.id = tf.team_id AND t.deleted_at IS NULL
      LEFT JOIN public.team_stats ts ON ts.team_id = t.id
      WHERE tf.follower_id = v_uid
    ) t_row;

  RETURN jsonb_build_object(
    'players', v_players,
    'teams', v_teams
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.list_my_following() TO authenticated;


-- =====================================================================
-- 2. GROUNDS OWNERSHIP & VERIFICATION REQUEST COLUMNS
-- =====================================================================
ALTER TABLE public.grounds
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verification_requested_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_grounds_owner_id ON public.grounds(owner_id) WHERE owner_id IS NOT NULL;
GRANT SELECT (owner_id, verification_requested_at) ON public.grounds TO authenticated;


-- =====================================================================
-- 3. EXTEND ground_bookings.status CHECK CONSTRAINT
-- =====================================================================
DO $$
DECLARE v_constraint_name text;
BEGIN
  SELECT c.conname INTO v_constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
   WHERE n.nspname = 'public'
     AND t.relname = 'ground_bookings'
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) ILIKE '%status%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.ground_bookings DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.ground_bookings
  ADD CONSTRAINT ground_bookings_status_check
  CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled'));

ALTER TABLE public.ground_bookings
  ADD COLUMN IF NOT EXISTS owner_note text;

-- Allow ground owners to read bookings for their own grounds
DROP POLICY IF EXISTS ground_bookings_owner_read ON public.ground_bookings;
CREATE POLICY ground_bookings_owner_read ON public.ground_bookings
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.grounds g
       WHERE g.id = ground_bookings.venue_id
         AND g.owner_id = auth.uid()
    )
  );


-- =====================================================================
-- 4. GROUND OWNER PORTAL RPCs
-- =====================================================================
CREATE OR REPLACE FUNCTION public.list_my_owned_grounds()
RETURNS TABLE (
  id uuid,
  name text,
  area_label text,
  verified boolean,
  verification_requested_at timestamptz,
  is_paid boolean,
  ownership_type text,
  hourly_rate_npr integer,
  owner_id uuid,
  pending_count bigint,
  confirmed_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_is_admin boolean := private.is_platform_admin();
BEGIN
  RETURN QUERY
  SELECT
    g.id,
    g.name,
    g.area_label,
    COALESCE(g.verified, false) AS verified,
    g.verification_requested_at,
    COALESCE(g.is_paid, false) AS is_paid,
    COALESCE(g.ownership_type, 'public') AS ownership_type,
    g.hourly_rate_npr,
    g.owner_id,
    (SELECT count(*) FROM public.ground_bookings b WHERE b.venue_id = g.id AND b.status = 'pending') AS pending_count,
    (SELECT count(*) FROM public.ground_bookings b WHERE b.venue_id = g.id AND b.status = 'confirmed' AND b.date >= CURRENT_DATE) AS confirmed_count
  FROM public.grounds g
  WHERE g.owner_id = v_uid OR v_is_admin
  ORDER BY g.name ASC;
END;
$$;
GRANT EXECUTE ON FUNCTION public.list_my_owned_grounds() TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_ground_ownership(p_ground_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_owner uuid;
BEGIN
  IF p_ground_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  PERFORM private.rate_limit('claim_ground_ownership', 10, interval '1 day');

  SELECT owner_id INTO v_owner FROM public.grounds WHERE id = p_ground_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_owner IS NOT NULL AND v_owner <> v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  UPDATE public.grounds
     SET owner_id = v_uid
   WHERE id = p_ground_id;

  PERFORM private.audit('ground_owner_claim', 'ground', p_ground_id::text, jsonb_build_object('owner_id', v_uid));
END;
$$;
GRANT EXECUTE ON FUNCTION public.claim_ground_ownership(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_update_ground_pricing(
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
  v_uid uuid := private.require_user(true);
  v_owner uuid;
  v_is_paid boolean := COALESCE(p_is_paid, false);
  v_ownership text := COALESCE(NULLIF(btrim(p_ownership_type), ''), CASE WHEN v_is_paid THEN 'private' ELSE 'public' END);
  v_rate integer := CASE WHEN v_is_paid THEN p_hourly_rate_npr ELSE NULL END;
BEGIN
  IF p_ground_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  IF v_ownership NOT IN ('public', 'private') THEN PERFORM private.fail('invalid_ownership_type', 400); END IF;
  IF v_rate IS NOT NULL AND (v_rate < 0 OR v_rate > 100000) THEN PERFORM private.fail('invalid_hourly_rate', 400); END IF;

  SELECT owner_id INTO v_owner FROM public.grounds WHERE id = p_ground_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_owner IS DISTINCT FROM v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  UPDATE public.grounds
     SET is_paid = v_is_paid,
         ownership_type = v_ownership,
         hourly_rate_npr = v_rate
   WHERE id = p_ground_id;

  PERFORM private.audit(
    'ground_owner_pricing_update',
    'ground',
    p_ground_id::text,
    jsonb_build_object('is_paid', v_is_paid, 'ownership_type', v_ownership, 'hourly_rate_npr', v_rate)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.owner_update_ground_pricing(uuid, boolean, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_request_ground_verification(p_ground_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_owner uuid;
  v_verified boolean;
BEGIN
  IF p_ground_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  PERFORM private.rate_limit('owner_request_ground_verification', 5, interval '1 day');

  SELECT owner_id, COALESCE(verified, false)
    INTO v_owner, v_verified
    FROM public.grounds
   WHERE id = p_ground_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_owner IS DISTINCT FROM v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  IF v_verified THEN RETURN; END IF;

  UPDATE public.grounds
     SET verification_requested_at = now()
   WHERE id = p_ground_id;

  PERFORM private.audit('ground_verification_request', 'ground', p_ground_id::text, jsonb_build_object('owner_id', v_uid));
END;
$$;
GRANT EXECUTE ON FUNCTION public.owner_request_ground_verification(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_owner_ground_bookings(
  p_ground_id uuid DEFAULT NULL,
  p_status text DEFAULT 'all'
)
RETURNS TABLE (
  id uuid,
  ground_id uuid,
  ground_name text,
  user_id uuid,
  booker_name text,
  date date,
  time_slot text,
  status text,
  paid_booking boolean,
  notes text,
  owner_note text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_is_admin boolean := private.is_platform_admin();
BEGIN
  RETURN QUERY
  SELECT
    b.id,
    g.id AS ground_id,
    g.name AS ground_name,
    b.user_id,
    COALESCE(p.display_name, 'Player') AS booker_name,
    b.date,
    b.time_slot,
    b.status,
    COALESCE(b.paid_booking, false) AS paid_booking,
    b.notes,
    b.owner_note,
    b.created_at
  FROM public.ground_bookings b
  JOIN public.grounds g ON g.id = b.venue_id
  LEFT JOIN public.profiles p ON p.id = b.user_id
  WHERE (g.owner_id = v_uid OR v_is_admin)
    AND (p_ground_id IS NULL OR g.id = p_ground_id)
    AND (p_status = 'all' OR p_status IS NULL OR b.status = p_status)
  ORDER BY b.date ASC, b.time_slot ASC
  LIMIT 200;
END;
$$;
GRANT EXECUTE ON FUNCTION public.list_owner_ground_bookings(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_decide_ground_booking(
  p_booking_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_is_admin boolean := private.is_platform_admin();
  v_booking public.ground_bookings%rowtype;
  v_ground_name text;
  v_ground_owner uuid;
  v_next text;
  v_clean_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  IF p_booking_id IS NULL OR p_decision NOT IN ('approve', 'reject') THEN
    PERFORM private.fail('validation', 400);
  END IF;

  SELECT * INTO v_booking FROM public.ground_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  SELECT name, owner_id INTO v_ground_name, v_ground_owner
    FROM public.grounds
   WHERE id = v_booking.venue_id;
  IF v_ground_owner IS DISTINCT FROM v_uid AND NOT v_is_admin THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  IF v_booking.status = 'cancelled' THEN
    PERFORM private.fail('conflict', 409);
  END IF;

  v_next := CASE WHEN p_decision = 'approve' THEN 'confirmed' ELSE 'rejected' END;

  -- Check exclusive paid slot conflict when approving
  IF v_next = 'confirmed' AND COALESCE(v_booking.paid_booking, false) AND EXISTS (
    SELECT 1 FROM public.ground_bookings b
     WHERE b.venue_id = v_booking.venue_id
       AND b.date = v_booking.date
       AND b.time_slot = v_booking.time_slot
       AND b.status = 'confirmed'
       AND b.id <> v_booking.id
  ) THEN
    PERFORM private.fail('already_booked', 409);
  END IF;

  UPDATE public.ground_bookings
     SET status = v_next,
         owner_note = COALESCE(v_clean_reason, owner_note)
   WHERE id = p_booking_id;

  PERFORM private.notify(
    v_booking.user_id,
    'ground_booking_' || v_next,
    'Ground booking ' || v_next,
    COALESCE(v_ground_name, 'Ground') || ' (' || v_booking.date::text || ' ' || v_booking.time_slot || ') has been ' || v_next ||
      CASE WHEN v_clean_reason IS NOT NULL THEN ': ' || v_clean_reason ELSE '.' END,
    jsonb_build_object('booking_id', p_booking_id, 'ground_id', v_booking.venue_id, 'status', v_next)
  );

  PERFORM private.audit(
    'ground_booking_' || p_decision,
    'ground_booking',
    p_booking_id::text,
    jsonb_build_object('ground_id', v_booking.venue_id, 'status', v_next)
  );

  RETURN v_next;
END;
$$;
GRANT EXECUTE ON FUNCTION public.owner_decide_ground_booking(uuid, text, text) TO authenticated;


-- =====================================================================
-- 5. REALTIME PUBLICATION (idempotent)
-- =====================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'user_follows'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_follows;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ground_bookings'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.ground_bookings;
    END IF;
  END IF;
END $$;

COMMIT;
