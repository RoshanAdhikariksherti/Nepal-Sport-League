-- =====================================================================
-- NSL Batch 1 (P0-04): Hardened Launch Guard for Paid Ground Bookings
--
-- Launch policy:
--   - Free / public ground bookings remain 100% open and functional.
--   - All existing Hybrid Ground Booking tables, columns, and historical
--     paid-booking rows are preserved untouched.
--   - private.is_paid_booking_enabled() is hardcoded to false so no
--     session-level SET GUC can bypass the launch guard.
--   - Enforces BEFORE INSERT OR UPDATE on public.ground_bookings (allowing
--     safe terminal cancel/reject/expire cleanup of unpaid historical rows)
--     and BEFORE INSERT OR UPDATE OR DELETE on public.ground_payment_transactions,
--     plus fail-closed rejection in public.verify_ground_booking_payment(...).
-- =====================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_reject_paid_booking_launch_guard ON public.ground_bookings;
DROP FUNCTION IF EXISTS public.reject_paid_booking_launch_guard();

CREATE OR REPLACE FUNCTION private.is_paid_booking_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT false;
$$;

REVOKE ALL ON FUNCTION private.is_paid_booking_enabled()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_paid_ground_booking_launch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old_paid_workflow boolean;
  v_new_paid_workflow boolean;
BEGIN
  IF private.is_paid_booking_enabled() THEN
    RETURN NEW;
  END IF;

  v_new_paid_workflow :=
       COALESCE(NEW.paid_booking, false)
    OR COALESCE(NEW.payment_status, 'not_required') <> 'not_required'
    OR NEW.status IN ('pending_owner_approval', 'awaiting_payment');

  IF TG_OP = 'INSERT' THEN
    IF v_new_paid_workflow THEN
      RAISE EXCEPTION 'paid_booking_disabled'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  v_old_paid_workflow :=
       COALESCE(OLD.paid_booking, false)
    OR COALESCE(OLD.payment_status, 'not_required') <> 'not_required'
    OR OLD.status IN ('pending_owner_approval', 'awaiting_payment');

  IF NOT v_old_paid_workflow THEN
    IF v_new_paid_workflow THEN
      RAISE EXCEPTION 'paid_booking_disabled'
        USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status IN ('cancelled', 'rejected', 'expired')
     AND NEW.paid_booking IS NOT DISTINCT FROM OLD.paid_booking
     AND COALESCE(OLD.payment_status, 'not_required') <> 'paid'
     AND (
       COALESCE(NEW.payment_status, 'not_required') IN ('not_required', 'expired')
       OR NEW.payment_status IS NOT DISTINCT FROM OLD.payment_status
     )
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'paid_booking_disabled'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION private.guard_paid_ground_booking_launch()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_paid_ground_booking_launch ON public.ground_bookings;
CREATE TRIGGER trg_guard_paid_ground_booking_launch
  BEFORE INSERT OR UPDATE ON public.ground_bookings
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_paid_ground_booking_launch();

CREATE OR REPLACE FUNCTION private.guard_paid_payment_tx_launch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_paid_booking_enabled() THEN
    RAISE EXCEPTION 'paid_booking_disabled'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_paid_payment_tx_launch()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_paid_payment_tx_launch
  ON public.ground_payment_transactions;

CREATE TRIGGER trg_guard_paid_payment_tx_launch
  BEFORE INSERT OR UPDATE OR DELETE
  ON public.ground_payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_paid_payment_tx_launch();

CREATE OR REPLACE FUNCTION public.verify_ground_booking_payment(
  p_booking_id uuid,
  p_provider text,
  p_external_ref text,
  p_amount_npr numeric,
  p_raw_meta jsonb DEFAULT '{}'::jsonb,
  p_currency text DEFAULT 'NPR'
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking public.ground_bookings%rowtype;
  v_ground RECORD;
  v_existing public.ground_payment_transactions%rowtype;
  v_provider text := lower(btrim(COALESCE(p_provider, '')));
  v_ref text := btrim(COALESCE(p_external_ref, ''));
  v_currency text := upper(btrim(COALESCE(p_currency, 'NPR')));
  v_amount numeric(10,2);
  v_expected_amount numeric(10,2);
  v_meta jsonb;
  v_event_ts timestamptz;
BEGIN
  IF NOT private.is_paid_booking_enabled() THEN
    RAISE EXCEPTION 'paid_booking_disabled' USING ERRCODE = '42501';
  END IF;

  IF p_booking_id IS NULL
     OR char_length(v_provider) < 2 OR char_length(v_provider) > 40
     OR char_length(v_ref) < 3 OR char_length(v_ref) > 128
     OR p_amount_npr IS NULL OR p_amount_npr <= 0
     OR v_currency <> 'NPR' THEN
    PERFORM private.fail('validation', 400);
  END IF;

  v_amount := round(p_amount_npr, 2);
  v_meta := CASE
    WHEN p_raw_meta IS NOT NULL AND jsonb_typeof(p_raw_meta) = 'object' AND octet_length(p_raw_meta::text) <= 4096
      THEN p_raw_meta
    ELSE '{}'::jsonb
  END;

  SELECT * INTO v_booking FROM public.ground_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  SELECT name, hourly_rate_npr, COALESCE(slot_duration_minutes, 60) AS slot_duration_minutes
    INTO v_ground
    FROM public.grounds
   WHERE id = v_booking.venue_id;

  SELECT * INTO v_existing
    FROM public.ground_payment_transactions
   WHERE provider = v_provider
     AND external_ref = v_ref
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing.booking_id = p_booking_id
       AND v_existing.user_id = v_booking.user_id
       AND round(v_existing.amount_npr, 2) = v_amount
       AND v_existing.currency = v_currency THEN
      IF v_existing.status = 'needs_reconciliation' THEN
        RETURN 'needs_reconciliation';
      ELSIF v_existing.status = 'failed' THEN
        RETURN 'failed';
      ELSIF v_existing.status = 'verified' THEN
        RETURN 'already_processed';
      END IF;
      RETURN v_existing.status;
    END IF;
    RETURN 'reference_conflict';
  END IF;

  v_expected_amount := v_booking.amount_npr;
  IF v_expected_amount IS NULL AND v_ground.hourly_rate_npr IS NOT NULL THEN
    v_expected_amount := round(
      (v_ground.hourly_rate_npr::numeric * COALESCE(v_booking.duration_minutes, v_ground.slot_duration_minutes, 60)::numeric) / 60.0,
      2
    );
  END IF;

  IF NOT COALESCE(v_booking.paid_booking, false)
     OR v_expected_amount IS NULL
     OR v_expected_amount <= 0
     OR v_amount <> round(v_expected_amount, 2)
     OR COALESCE(v_booking.currency, 'NPR') <> v_currency THEN
    BEGIN
      INSERT INTO public.ground_payment_transactions (
        booking_id, user_id, provider, external_ref, amount_npr, currency, status, raw_meta, verified_at
      )
      VALUES (
        p_booking_id, v_booking.user_id, v_provider, v_ref, v_amount, v_currency,
        'needs_reconciliation',
        v_meta || jsonb_build_object('reconcile_reason', 'amount_mismatch', 'expected_amount_npr', v_expected_amount),
        NULL
      );
    EXCEPTION WHEN unique_violation THEN
      SELECT * INTO v_existing
        FROM public.ground_payment_transactions
       WHERE provider = v_provider AND external_ref = v_ref;
      IF FOUND AND v_existing.booking_id = p_booking_id AND v_existing.user_id = v_booking.user_id AND round(v_existing.amount_npr, 2) = v_amount AND v_existing.currency = v_currency THEN
        IF v_existing.status = 'needs_reconciliation' THEN
          RETURN 'needs_reconciliation';
        ELSIF v_existing.status = 'verified' THEN
          RETURN 'already_processed';
        END IF;
        RETURN v_existing.status;
      END IF;
      RETURN 'reference_conflict';
    END;
    RETURN 'amount_mismatch';
  END IF;

  IF v_booking.status = 'awaiting_payment'
     AND v_booking.payment_expires_at IS NOT NULL
     AND v_booking.payment_expires_at < now() THEN
    UPDATE public.ground_bookings
       SET status = 'expired',
           payment_status = 'expired'
     WHERE id = p_booking_id;
    v_booking.status := 'expired';
    v_booking.payment_status := 'expired';
  END IF;

  IF v_booking.status <> 'awaiting_payment' THEN
    BEGIN
      INSERT INTO public.ground_payment_transactions (
        booking_id, user_id, provider, external_ref, amount_npr, currency, status, raw_meta, verified_at
      )
      VALUES (
        p_booking_id, v_booking.user_id, v_provider, v_ref, v_amount, v_currency,
        'needs_reconciliation',
        v_meta || jsonb_build_object('reconcile_reason', 'booking_' || v_booking.status),
        NULL
      );
    EXCEPTION WHEN unique_violation THEN
      SELECT * INTO v_existing
        FROM public.ground_payment_transactions
       WHERE provider = v_provider AND external_ref = v_ref;
      IF FOUND AND v_existing.booking_id = p_booking_id AND v_existing.user_id = v_booking.user_id AND round(v_existing.amount_npr, 2) = v_amount AND v_existing.currency = v_currency THEN
        IF v_existing.status = 'needs_reconciliation' THEN
          RETURN 'needs_reconciliation';
        ELSIF v_existing.status = 'verified' THEN
          RETURN 'already_processed';
        END IF;
        RETURN v_existing.status;
      END IF;
      RETURN 'reference_conflict';
    END;
    RETURN 'needs_reconciliation';
  END IF;

  BEGIN
    INSERT INTO public.ground_payment_transactions (
      booking_id, user_id, provider, external_ref, amount_npr, currency, status, raw_meta, verified_at
    )
    VALUES (
      p_booking_id, v_booking.user_id, v_provider, v_ref, v_amount, v_currency, 'verified', v_meta, now()
    );
  EXCEPTION WHEN unique_violation THEN
    SELECT * INTO v_existing
      FROM public.ground_payment_transactions
     WHERE provider = v_provider AND external_ref = v_ref;
    IF FOUND THEN
      IF v_existing.booking_id = p_booking_id AND v_existing.user_id = v_booking.user_id AND round(v_existing.amount_npr, 2) = v_amount AND v_existing.currency = v_currency THEN
        IF v_existing.status = 'needs_reconciliation' THEN
          RETURN 'needs_reconciliation';
        ELSIF v_existing.status = 'verified' THEN
          RETURN 'already_processed';
        END IF;
        RETURN v_existing.status;
      END IF;
      RETURN 'reference_conflict';
    END IF;
    INSERT INTO public.ground_payment_transactions (
      booking_id, user_id, provider, external_ref, amount_npr, currency, status, raw_meta, verified_at
    )
    VALUES (
      p_booking_id, v_booking.user_id, v_provider, v_ref, v_amount, v_currency,
      'needs_reconciliation',
      v_meta || jsonb_build_object('reconcile_reason', 'duplicate_payment_for_booking'),
      NULL
    )
    ON CONFLICT (provider, external_ref) DO NOTHING;
    RETURN 'needs_reconciliation';
  END;

  UPDATE public.ground_bookings
     SET status = 'confirmed',
         payment_status = 'paid'
   WHERE id = p_booking_id;

  BEGIN
    v_event_ts := (v_booking.date::text || ' ' || v_booking.time_slot || ':00')::timestamp AT TIME ZONE 'Asia/Kathmandu';
    INSERT INTO public.calendar_events (user_id, title, date, type, details)
    VALUES (
      v_booking.user_id,
      'Ground Booking: ' || COALESCE(v_ground.name, 'Ground') || ' (' || v_booking.time_slot || ')',
      v_event_ts,
      'training',
      jsonb_build_object(
        'venue_id', v_booking.venue_id,
        'slot', v_booking.time_slot,
        'duration_minutes', v_booking.duration_minutes,
        'ground_name', v_ground.name,
        'booking_id', p_booking_id
      )
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  PERFORM private.notify(
    v_booking.user_id,
    'ground_booking_confirmed',
    'Booking confirmed!',
    'Payment verified for ' || COALESCE(v_ground.name, 'Ground') || ' (' || v_booking.date::text || ' ' || v_booking.time_slot || ').',
    jsonb_build_object('booking_id', p_booking_id, 'ground_id', v_booking.venue_id, 'status', 'confirmed')
  );

  RETURN 'confirmed';
END;
$$;

REVOKE ALL ON FUNCTION public.verify_ground_booking_payment(uuid, text, text, numeric, jsonb, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_ground_booking_payment(uuid, text, text, numeric, jsonb, text)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
