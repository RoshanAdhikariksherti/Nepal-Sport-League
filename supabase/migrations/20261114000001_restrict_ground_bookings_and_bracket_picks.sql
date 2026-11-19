-- =====================================================================
-- NSL - Migration: Restrict Ground Bookings RLS and Bracket Picks Store
-- 1. Tighten ground_bookings_read policy to owner, venue staff, and admins.
-- 2. Add get_booked_slots RPC for slot availability lookup without exposing
--    user IDs or notes.
-- 3. Add tournament_bracket_picks table and RPCs for server-side persistence.
-- =====================================================================

-- Safe overload for is_platform_admin with user id argument
CREATE OR REPLACE FUNCTION private.is_platform_admin(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM private.platform_admins WHERE user_id = p_user);
$$;
GRANT EXECUTE ON FUNCTION private.is_platform_admin(uuid) TO authenticated, service_role;

-- 1. Restrict ground_bookings_read
DROP POLICY IF EXISTS ground_bookings_read ON public.ground_bookings;
CREATE POLICY ground_bookings_read ON public.ground_bookings
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR venue_id IN (SELECT id FROM public.grounds WHERE created_by = auth.uid())
    OR private.is_platform_admin()
  );

-- 2. Clean RPC for ground availability lookup
CREATE OR REPLACE FUNCTION public.get_booked_slots(p_venue_id uuid, p_date date)
RETURNS TABLE (time_slot text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT time_slot
    FROM public.ground_bookings
   WHERE venue_id = p_venue_id
     AND date = p_date
     AND status = 'confirmed';
$$;

REVOKE ALL ON FUNCTION public.get_booked_slots(uuid, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_booked_slots(uuid, date) TO authenticated, anon;

-- 3. Server-side bracket picks store
CREATE TABLE IF NOT EXISTS public.tournament_bracket_picks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  league_id TEXT NOT NULL,
  picks JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, league_id)
);

CREATE INDEX IF NOT EXISTS idx_bracket_picks_user_league
  ON public.tournament_bracket_picks (user_id, league_id);

ALTER TABLE public.tournament_bracket_picks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bracket_picks_user_all ON public.tournament_bracket_picks;
CREATE POLICY bracket_picks_user_all ON public.tournament_bracket_picks
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tournament_bracket_picks TO authenticated;

-- RPC to save bracket tournament picks
CREATE OR REPLACE FUNCTION public.save_bracket_picks(p_league_id text, p_picks jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
BEGIN
  IF p_league_id IS NULL OR length(trim(p_league_id)) = 0 THEN
    PERFORM private.fail('validation', 400);
  END IF;

  INSERT INTO public.tournament_bracket_picks (user_id, league_id, picks, updated_at)
  VALUES (v_uid, p_league_id, coalesce(p_picks, '[]'::jsonb), now())
  ON CONFLICT (user_id, league_id) DO UPDATE
    SET picks = EXCLUDED.picks,
        updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.save_bracket_picks(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_bracket_picks(text, jsonb) TO authenticated;

-- RPC to load bracket tournament picks
CREATE OR REPLACE FUNCTION public.get_bracket_picks(p_league_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_picks jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT picks INTO v_picks
    FROM public.tournament_bracket_picks
   WHERE user_id = v_uid AND league_id = p_league_id;

  RETURN coalesce(v_picks, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_bracket_picks(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_bracket_picks(text) TO authenticated;
