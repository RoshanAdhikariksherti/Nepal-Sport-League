-- =====================================================================
-- NSL - 20261220000001_book_ground_paid_only_guarantee.sql
--
-- Availability guarantee is a PAID-only promise.
--   * Paid (private) ground  -> we guarantee the slot is exclusive. The
--     booking is rejected if someone already holds that (ground, date, slot)
--     and a partial unique index enforces it even under concurrency.
--   * Public / free ground   -> we make NO exclusivity promise. A slot that
--     another user has reserved stays bookable (best-effort "reserve" with no
--     guarantee), so the conflict check and the unique guard are skipped.
--
-- This replaces the previous unconditional uniqueness on
-- (venue_id, date, time_slot), which wrongly blocked duplicate holds on free
-- grounds (and even blocked re-booking a paid slot after a cancel left a
-- 'cancelled' row behind).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Snapshot whether a booking carries a paid (guaranteed) hold.
-- ---------------------------------------------------------------------
ALTER TABLE public.ground_bookings
  ADD COLUMN IF NOT EXISTS paid_booking boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.ground_bookings.paid_booking IS
  'true = paid/private ground hold (exclusive, guaranteed); false = public/free ground hold (no availability guarantee).';

-- Backfill existing rows from the ground's current pricing so historical paid
-- bookings keep their exclusivity.
UPDATE public.ground_bookings gb
   SET paid_booking = coalesce(g.is_paid, false)
  FROM public.grounds g
 WHERE g.id = gb.venue_id
   AND gb.paid_booking = false;

-- ---------------------------------------------------------------------
-- 2. Replace unconditional uniqueness with a PAID-only partial guard.
-- ---------------------------------------------------------------------
-- Drop the original table-level UNIQUE (venue_id, date, time_slot) and the
-- earlier status-only partial index; both over-constrained free grounds.
ALTER TABLE public.ground_bookings
  DROP CONSTRAINT IF EXISTS ground_bookings_venue_id_date_time_slot_key;
DROP INDEX IF EXISTS public.ground_bookings_active_slot;

-- Only confirmed PAID holds are exclusive. Free/public holds may overlap.
CREATE UNIQUE INDEX IF NOT EXISTS ground_bookings_paid_active_slot
  ON public.ground_bookings (venue_id, date, time_slot)
  WHERE status = 'confirmed' AND paid_booking = true;

-- ---------------------------------------------------------------------
-- 3. book_ground: enforce the conflict check for paid grounds only.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.book_ground(
  p_ground_id UUID,
  p_date DATE,
  p_time_slot TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user(true);
  v_notes TEXT := private.v_opt_text(p_notes, 200);
  v_ground RECORD;
  v_booking_id UUID;
  v_event_ts TIMESTAMPTZ;
  v_paid BOOLEAN;
BEGIN
  -- Rate limit booking attempts to 30 per day
  PERFORM private.rate_limit('book_ground', 30, interval '1 day');

  -- Validate ground and read its pricing type
  SELECT id, name, is_paid INTO v_ground FROM public.grounds WHERE id = p_ground_id;
  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;
  v_paid := coalesce(v_ground.is_paid, false);

  -- Validate date range: must be today or in future up to 90 days
  IF p_date < CURRENT_DATE OR p_date > CURRENT_DATE + interval '90 days' THEN
    PERFORM private.fail('invalid_date', 400);
  END IF;

  -- Validate slot format (e.g. HH:MM)
  IF p_time_slot IS NULL OR NOT (p_time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$') THEN
    PERFORM private.fail('invalid_slot', 400);
  END IF;

  -- Availability guarantee applies ONLY to paid (private) grounds.
  -- Public/free grounds are open access: no exclusivity is promised, so a slot
  -- already held by another user remains bookable.
  IF v_paid AND EXISTS (
    SELECT 1 FROM public.ground_bookings
     WHERE venue_id = p_ground_id
       AND date = p_date
       AND time_slot = p_time_slot
       AND status = 'confirmed'
  ) THEN
    PERFORM private.fail('already_booked', 409);
  END IF;

  -- Insert booking (paid_booking drives whether the partial unique guard applies)
  INSERT INTO public.ground_bookings (venue_id, user_id, date, time_slot, status, notes, paid_booking)
  VALUES (p_ground_id, v_uid, p_date, p_time_slot, 'confirmed', v_notes, v_paid)
  RETURNING id INTO v_booking_id;

  -- Add to user's calendar
  BEGIN
    v_event_ts := (p_date::TEXT || ' ' || p_time_slot || ':00')::TIMESTAMP AT TIME ZONE 'Asia/Kathmandu';
    INSERT INTO public.calendar_events (user_id, title, date, type, details)
    VALUES (
      v_uid,
      'Ground Booking: ' || v_ground.name || ' (' || p_time_slot || ')',
      v_event_ts,
      'training',
      jsonb_build_object('venue_id', p_ground_id, 'slot', p_time_slot, 'ground_name', v_ground.name, 'booking_id', v_booking_id)
    );
  EXCEPTION WHEN OTHERS THEN
    -- Calendar event creation is best-effort and does not roll back the booking
    NULL;
  END;

  RETURN v_booking_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.book_ground(UUID, DATE, TEXT, TEXT) TO authenticated;
