-- =====================================================================
-- NSL: Hybrid Ground Booking + Admin-Verified Ownership + Payment Ledger
--
-- Public / Free Ground:
--   Player selects slot -> Atomic exclusive reservation -> confirmed
--   payment_status = 'not_required', amount_npr = 0
--
-- Private / Paid Ground (must have owner_id assigned):
--   Player requests -> pending_owner_approval (payment_status = 'unpaid')
--                      pricing snapshot captured server-side
--   Owner approves  -> awaiting_payment (payment_status = 'pending', 24h expiry)
--   Server verifies -> confirmed (payment_status = 'paid')
--                      exact amount & currency check + idempotency + expiry check
--   Reject / Cancel / Expire -> releases slot immediately
--
-- Ownership Security:
--   Player submits claim (ground_ownership_claims)
--   -> Platform Admin verifies & approves -> grounds.owner_id assigned
--      (ground row locked, owner_id IS NULL rechecked, competing claims rejected)
--
-- Custom Slot Duration & Overlap Protection:
--   Owner configures slot_duration_minutes (30-240, step 15), opening_time, closing_time.
--   GiST exclusion constraint prevents overlapping active bookings on the same ground & date.
--   B-tree unique partial index also guards identical (venue_id, date, time_slot).
-- =====================================================================
BEGIN;CREATE EXTENSION IF NOT EXISTS "btree_gist";-- Immutable helper converting (start_time, end_time) to a minute range [start, end)
CREATE
OR REPLACE FUNCTION private.slot_minute_range(p_start time, p_end time) RETURNS int4range LANGUAGE sql IMMUTABLE
SET
    search_path = '' AS $ $
SELECT
    pg_catalog.int4range(
        (
            EXTRACT(
                HOUR
                FROM
                    p_start
            ) :: int * 60
        ) + EXTRACT(
            MINUTE
            FROM
                p_start
        ) :: int,
        (
            EXTRACT(
                HOUR
                FROM
                    p_end
            ) :: int * 60
        ) + EXTRACT(
            MINUTE
            FROM
                p_end
        ) :: int,
        '[)'
    );$ $;-- =====================================================================
    -- 1. GROUNDS OWNERSHIP, VERIFICATION & CUSTOM SLOT CONFIGURATION
    -- =====================================================================
ALTER TABLE
    public.grounds
ADD
    COLUMN IF NOT EXISTS owner_id uuid REFERENCES public.profiles(id) ON DELETE
SET
    NULL,
ADD
    COLUMN IF NOT EXISTS verification_requested_at timestamptz,
ADD
    COLUMN IF NOT EXISTS slot_duration_minutes integer NOT NULL DEFAULT 60,
ADD
    COLUMN IF NOT EXISTS opening_time time NOT NULL DEFAULT '06:00' :: time,
ADD
    COLUMN IF NOT EXISTS closing_time time NOT NULL DEFAULT '21:00' :: time;DO $ $ BEGIN IF NOT EXISTS (
        SELECT
            1
        FROM
            pg_constraint
        WHERE
            conname = 'grounds_slot_duration_check'
            AND conrelid = 'public.grounds' :: regclass
    ) THEN
ALTER TABLE
    public.grounds
ADD
    CONSTRAINT grounds_slot_duration_check CHECK (
        slot_duration_minutes BETWEEN 30
        AND 240
        AND slot_duration_minutes % 15 = 0
    );END IF;IF NOT EXISTS (
        SELECT
            1
        FROM
            pg_constraint
        WHERE
            conname = 'grounds_opening_closing_check'
            AND conrelid = 'public.grounds' :: regclass
    ) THEN
ALTER TABLE
    public.grounds
ADD
    CONSTRAINT grounds_opening_closing_check CHECK (closing_time > opening_time);END IF;END $ $;CREATE INDEX IF NOT EXISTS idx_grounds_owner_id ON public.grounds(owner_id)
WHERE
    owner_id IS NOT NULL;GRANT
SELECT
    (
        owner_id,
        verification_requested_at,
        slot_duration_minutes,
        opening_time,
        closing_time
    ) ON public.grounds TO authenticated;-- =====================================================================
    -- 2. GROUND OWNERSHIP CLAIMS (Claim -> Admin Review -> Owner Assignment)
    -- =====================================================================
    CREATE TABLE IF NOT EXISTS public.ground_ownership_claims (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        ground_id uuid NOT NULL REFERENCES public.grounds(id) ON DELETE CASCADE,
        claimant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        evidence_note text CHECK (private.is_clean_opt(evidence_note, 1000)),
        status text NOT NULL DEFAULT 'pending' CHECK (
            status IN ('pending', 'approved', 'rejected', 'cancelled')
        ),
        reviewed_by uuid REFERENCES public.profiles(id) ON DELETE
        SET
            NULL,
            review_note text CHECK (private.is_clean_opt(review_note, 500)),
            reviewed_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
    );CREATE UNIQUE INDEX IF NOT EXISTS uq_ground_ownership_claims_pending ON public.ground_ownership_claims (ground_id, claimant_id)
WHERE
    status = 'pending';CREATE INDEX IF NOT EXISTS idx_ground_ownership_claims_status ON public.ground_ownership_claims (status, created_at DESC);
ALTER TABLE
    public.ground_ownership_claims ENABLE ROW LEVEL SECURITY;REVOKE ALL ON public.ground_ownership_claims
FROM
    PUBLIC,
    anon,
    authenticated;GRANT
SELECT
    ON public.ground_ownership_claims TO authenticated;DROP POLICY IF EXISTS ground_ownership_claims_read ON public.ground_ownership_claims;CREATE POLICY ground_ownership_claims_read ON public.ground_ownership_claims FOR
SELECT
    TO authenticated USING (
        claimant_id = auth.uid()
        OR private.is_platform_admin()
    );DROP TRIGGER IF EXISTS ground_ownership_claims_touch ON public.ground_ownership_claims;CREATE TRIGGER ground_ownership_claims_touch BEFORE
UPDATE
    ON public.ground_ownership_claims FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();-- =====================================================================
    -- 3. GROUND BOOKINGS LIFECYCLE, PRICING SNAPSHOT & OVERLAP PROTECTION
    -- =====================================================================
ALTER TABLE
    public.ground_bookings
ADD
    COLUMN IF NOT EXISTS paid_booking boolean NOT NULL DEFAULT false,
ADD
    COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'not_required',
ADD
    COLUMN IF NOT EXISTS payment_expires_at timestamptz,
ADD
    COLUMN IF NOT EXISTS approved_at timestamptz,
ADD
    COLUMN IF NOT EXISTS owner_note text,
ADD
    COLUMN IF NOT EXISTS start_time time,
ADD
    COLUMN IF NOT EXISTS end_time time,
ADD
    COLUMN IF NOT EXISTS duration_minutes integer,
ADD
    COLUMN IF NOT EXISTS hourly_rate_snapshot_npr integer,
ADD
    COLUMN IF NOT EXISTS amount_npr numeric(10, 2),
ADD
    COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'NPR';-- Legacy backfill: preserve paid classification from grounds.is_paid
UPDATE
    public.ground_bookings gb
SET
    paid_booking = COALESCE(g.is_paid, false)
FROM
    public.grounds g
WHERE
    g.id = gb.venue_id
    AND gb.paid_booking = false
    AND COALESCE(g.is_paid, false) = true;-- Legacy backfill: populate start_time / end_time / duration_minutes for HH:MM slots
UPDATE
    public.ground_bookings gb
SET
    start_time = gb.time_slot :: time,
    duration_minutes = COALESCE(g.slot_duration_minutes, 60),
    end_time = (
        gb.time_slot :: time + make_interval(mins = > COALESCE(g.slot_duration_minutes, 60))
    )
FROM
    public.grounds g
WHERE
    g.id = gb.venue_id
    AND gb.start_time IS NULL
    AND gb.time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$'
    AND (
        EXTRACT(
            HOUR
            FROM
                gb.time_slot :: time
        ) :: int * 60 + EXTRACT(
            MINUTE
            FROM
                gb.time_slot :: time
        ) :: int + COALESCE(g.slot_duration_minutes, 60)
    ) <= 1440;-- Legacy pricing backfill:
    -- Never infer historical paid amounts from today's ground pricing.
    -- Free legacy bookings have no payment obligation.
UPDATE
    public.ground_bookings gb
SET
    hourly_rate_snapshot_npr = NULL,
    amount_npr = CASE WHEN COALESCE(gb.paid_booking, false) THEN NULL ELSE 0 END,
    payment_status = CASE WHEN COALESCE(gb.paid_booking, false) THEN 'unpaid' ELSE 'not_required' END
WHERE
    gb.amount_npr IS NULL;-- Normalize legacy 'pending' status rows before adding strict CHECK
UPDATE
    public.ground_bookings
SET
    status = 'pending_owner_approval'
WHERE
    status = 'pending';-- Normalize legacy paid bookings still sitting in unpaid/not_required
UPDATE
    public.ground_bookings
SET
    payment_status = 'unpaid'
WHERE
    paid_booking = true
    AND status = 'pending_owner_approval'
    AND payment_status = 'not_required';-- Replace only known legacy booking constraints.
ALTER TABLE
    public.ground_bookings DROP CONSTRAINT IF EXISTS ground_bookings_status_check,
    DROP CONSTRAINT IF EXISTS ground_bookings_amount_check,
    DROP CONSTRAINT IF EXISTS ground_bookings_currency_check,
    DROP CONSTRAINT IF EXISTS ground_bookings_duration_check,
    DROP CONSTRAINT IF EXISTS ground_bookings_time_range_check;
ALTER TABLE
    public.ground_bookings
ADD
    CONSTRAINT ground_bookings_status_check CHECK (
        status IN (
            'pending_owner_approval',
            'awaiting_payment',
            'confirmed',
            'rejected',
            'cancelled',
            'expired'
        )
    ),
ADD
    CONSTRAINT ground_bookings_payment_status_check CHECK (
        payment_status IN (
            'not_required',
            'unpaid',
            'pending',
            'paid',
            'expired',
            'refunded'
        )
    ),
ADD
    CONSTRAINT ground_bookings_amount_check CHECK (
        amount_npr IS NULL
        OR amount_npr >= 0
    ),
ADD
    CONSTRAINT ground_bookings_currency_check CHECK (currency = 'NPR'),
ADD
    CONSTRAINT ground_bookings_duration_check CHECK (
        duration_minutes IS NULL
        OR (
            duration_minutes BETWEEN 30
            AND 240
            AND duration_minutes % 15 = 0
        )
    ),
ADD
    CONSTRAINT ground_bookings_time_range_check CHECK (
        (
            start_time IS NULL
            AND end_time IS NULL
        )
        OR (
            start_time IS NOT NULL
            AND end_time IS NOT NULL
            AND end_time > start_time
        )
    );-- Drop old over-narrow / unconditional unique guards
ALTER TABLE
    public.ground_bookings DROP CONSTRAINT IF EXISTS ground_bookings_venue_id_date_time_slot_key,
    DROP CONSTRAINT IF EXISTS ground_bookings_no_overlap;DROP INDEX IF EXISTS public.ground_bookings_active_slot;DROP INDEX IF EXISTS public.ground_bookings_paid_active_slot;-- Exclusive slot protection for BOTH public/free AND private/paid grounds.
    -- Rejected, cancelled, and expired bookings release the slot automatically.
    CREATE UNIQUE INDEX IF NOT EXISTS ground_bookings_active_slot_uq ON public.ground_bookings (venue_id, date, time_slot)
WHERE
    status IN (
        'pending_owner_approval',
        'awaiting_payment',
        'confirmed'
    );-- Range-based overlap protection for custom slot durations (e.g. 30, 60, 90, 120 min)
ALTER TABLE
    public.ground_bookings
ADD
    CONSTRAINT ground_bookings_no_overlap EXCLUDE USING gist (
        venue_id WITH =,
        date WITH =,
        private.slot_minute_range(start_time, end_time) WITH & &
    )
WHERE
    (
        status IN (
            'pending_owner_approval',
            'awaiting_payment',
            'confirmed'
        )
        AND start_time IS NOT NULL
        AND end_time IS NOT NULL
    );-- Allow ground owners to read bookings for their own grounds
    DROP POLICY IF EXISTS ground_bookings_owner_read ON public.ground_bookings;CREATE POLICY ground_bookings_owner_read ON public.ground_bookings FOR
SELECT
    TO authenticated USING (
        EXISTS (
            SELECT
                1
            FROM
                public.grounds g
            WHERE
                g.id = ground_bookings.venue_id
                AND g.owner_id = auth.uid()
        )
    );-- =====================================================================
    -- 4. PROVIDER-INDEPENDENT PAYMENT TRANSACTIONS LEDGER
    -- =====================================================================
    CREATE TABLE IF NOT EXISTS public.ground_payment_transactions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid NOT NULL REFERENCES public.ground_bookings(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
        provider text NOT NULL CHECK (
            char_length(btrim(provider)) BETWEEN 2
            AND 40
        ),
        external_ref text NOT NULL CHECK (
            char_length(btrim(external_ref)) BETWEEN 3
            AND 128
        ),
        amount_npr numeric(10, 2) NOT NULL CHECK (amount_npr >= 0),
        currency text NOT NULL DEFAULT 'NPR' CHECK (currency = 'NPR'),
        status text NOT NULL DEFAULT 'initiated' CHECK (
            status IN (
                'initiated',
                'verified',
                'failed',
                'refunded',
                'needs_reconciliation'
            )
        ),
        raw_meta jsonb NOT NULL DEFAULT '{}' :: jsonb,
        verified_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (provider, external_ref)
    );-- Ensure existing tables created by earlier drafts also get hardened defaults & columns
ALTER TABLE
    public.ground_payment_transactions
ALTER COLUMN
    status
SET
    DEFAULT 'initiated',
ADD
    COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'NPR';DO $ $ BEGIN IF NOT EXISTS (
        SELECT
            1
        FROM
            pg_constraint
        WHERE
            conname = 'ground_payment_tx_currency_check'
            AND conrelid = 'public.ground_payment_transactions' :: regclass
    ) THEN
ALTER TABLE
    public.ground_payment_transactions
ADD
    CONSTRAINT ground_payment_tx_currency_check CHECK (currency = 'NPR');END IF;IF NOT EXISTS (
        SELECT
            1
        FROM
            pg_constraint
        WHERE
            conname = 'ground_payment_tx_raw_meta_check'
            AND conrelid = 'public.ground_payment_transactions' :: regclass
    ) THEN
ALTER TABLE
    public.ground_payment_transactions
ADD
    CONSTRAINT ground_payment_tx_raw_meta_check CHECK (
        jsonb_typeof(raw_meta) = 'object'
        AND octet_length(raw_meta :: text) <= 4096
    );END IF;END $ $;-- Prevent two different external references from both being verified for the same booking
    CREATE UNIQUE INDEX IF NOT EXISTS uq_ground_payment_tx_verified_booking ON public.ground_payment_transactions (booking_id)
WHERE
    status = 'verified';CREATE INDEX IF NOT EXISTS idx_ground_payment_tx_booking ON public.ground_payment_transactions(booking_id);
ALTER TABLE
    public.ground_payment_transactions ENABLE ROW LEVEL SECURITY;REVOKE ALL ON public.ground_payment_transactions
FROM
    PUBLIC,
    anon,
    authenticated;GRANT
SELECT
    ON public.ground_payment_transactions TO authenticated;GRANT
SELECT,
    INSERT,
UPDATE
    ON public.ground_payment_transactions TO service_role;DROP POLICY IF EXISTS ground_payment_transactions_read ON public.ground_payment_transactions;CREATE POLICY ground_payment_transactions_read ON public.ground_payment_transactions FOR
SELECT
    TO authenticated USING (
        user_id = auth.uid()
        OR private.is_platform_admin()
        OR EXISTS (
            SELECT
                1
            FROM
                public.ground_bookings b
                JOIN public.grounds g ON g.id = b.venue_id
            WHERE
                b.id = ground_payment_transactions.booking_id
                AND g.owner_id = auth.uid()
        )
    );DROP TRIGGER IF EXISTS ground_payment_transactions_touch ON public.ground_payment_transactions;CREATE TRIGGER ground_payment_transactions_touch BEFORE
UPDATE
    ON public.ground_payment_transactions FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();-- =====================================================================
    -- 5. HYBRID book_ground() — ATOMIC EXCLUSIVE RESERVATION + PRICING SNAPSHOT
    -- =====================================================================
    CREATE
    OR REPLACE FUNCTION public.book_ground(
        p_ground_id uuid,
        p_date date,
        p_time_slot text,
        p_notes text DEFAULT NULL
    ) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user(true);v_notes text: = private.v_opt_text(p_notes, 200);v_ground RECORD;v_booking_id uuid;v_event_ts timestamptz;v_paid boolean;v_status text;v_payment_status text;v_today_npt date: = (now() AT TIME ZONE 'Asia/Kathmandu') :: date;v_start time;v_end time;v_start_mins integer;v_end_mins integer;v_open_mins integer;v_close_mins integer;v_duration integer;v_rate integer;v_amount numeric(10, 2);BEGIN PERFORM private.rate_limit('book_ground', 30, interval '1 day');-- Lock ground row FOR SHARE so owner schedule changes (FOR UPDATE) cannot race with booking
SELECT
    id,
    name,
    verified,
    is_paid,
    ownership_type,
    owner_id,
    hourly_rate_npr,
    COALESCE(slot_duration_minutes, 60) AS slot_duration_minutes,
    COALESCE(opening_time, '06:00' :: time) AS opening_time,
    COALESCE(closing_time, '21:00' :: time) AS closing_time INTO v_ground
FROM
    public.grounds
WHERE
    id = p_ground_id FOR SHARE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;IF NOT COALESCE(v_ground.verified, false) THEN PERFORM private.fail('ground_not_verified', 403);END IF;IF p_date IS NULL
    OR p_date < v_today_npt
    OR p_date > v_today_npt + 90 THEN PERFORM private.fail('invalid_date', 400);END IF;IF p_time_slot IS NULL
    OR NOT (p_time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$') THEN PERFORM private.fail('invalid_slot', 400);END IF;v_start: = p_time_slot :: time;v_duration: = v_ground.slot_duration_minutes;v_start_mins: = (
        EXTRACT(
            HOUR
            FROM
                v_start
        ) :: int * 60
    ) + EXTRACT(
        MINUTE
        FROM
            v_start
    ) :: int;v_end_mins: = v_start_mins + v_duration;v_open_mins: = (
        EXTRACT(
            HOUR
            FROM
                v_ground.opening_time
        ) :: int * 60
    ) + EXTRACT(
        MINUTE
        FROM
            v_ground.opening_time
    ) :: int;v_close_mins: = (
        EXTRACT(
            HOUR
            FROM
                v_ground.closing_time
        ) :: int * 60
    ) + EXTRACT(
        MINUTE
        FROM
            v_ground.closing_time
    ) :: int;-- Enforce exact same slot-generation grid as get_ground_available_slots()
    IF v_end_mins > 1440
    OR v_start_mins < v_open_mins
    OR v_end_mins > v_close_mins
    OR ((v_start_mins - v_open_mins) % v_duration) <> 0 THEN PERFORM private.fail('invalid_slot', 400);END IF;v_end: = v_start + make_interval(mins = > v_duration);v_paid: = COALESCE(v_ground.is_paid, false);IF v_paid THEN -- Enforce consistency between is_paid and ownership_type
    IF COALESCE(v_ground.ownership_type, 'public') <> 'private' THEN PERFORM private.fail('inconsistent_ground_config', 409);END IF;-- Prevent bookings from getting stuck pending when a paid ground has no verified owner yet
    IF v_ground.owner_id IS NULL THEN PERFORM private.fail('ground_owner_required', 409);END IF;IF v_ground.hourly_rate_npr IS NULL
    OR v_ground.hourly_rate_npr <= 0 THEN PERFORM private.fail('ground_rate_not_configured', 409);END IF;v_status: = 'pending_owner_approval';v_payment_status: = 'unpaid';v_rate: = v_ground.hourly_rate_npr;v_amount: = round(
        (v_rate :: numeric * v_duration :: numeric) / 60.0,
        2
    );ELSE -- Free grounds must have consistent public ownership and no paid rate.
    IF COALESCE(v_ground.ownership_type, 'public') <> 'public'
    OR v_ground.hourly_rate_npr IS NOT NULL THEN PERFORM private.fail('inconsistent_ground_config', 409);END IF;v_status: = 'confirmed';v_payment_status: = 'not_required';v_rate: = 0;v_amount: = 0;END IF;BEGIN
INSERT INTO
    public.ground_bookings (
        venue_id,
        user_id,
        date,
        time_slot,
        start_time,
        end_time,
        duration_minutes,
        hourly_rate_snapshot_npr,
        amount_npr,
        currency,
        status,
        payment_status,
        notes,
        paid_booking
    )
VALUES
    (
        p_ground_id,
        v_uid,
        p_date,
        p_time_slot,
        v_start,
        v_end,
        v_duration,
        v_rate,
        v_amount,
        'NPR',
        v_status,
        v_payment_status,
        v_notes,
        v_paid
    ) RETURNING id INTO v_booking_id;EXCEPTION WHEN unique_violation
    OR exclusion_violation THEN PERFORM private.fail('already_booked', 409);END;-- Add confirmed public/free booking to player calendar immediately
    IF v_status = 'confirmed' THEN BEGIN v_event_ts: = (p_date :: text || ' ' || p_time_slot || ':00') :: timestamp AT TIME ZONE 'Asia/Kathmandu';
INSERT INTO
    public.calendar_events (user_id, title, date, type, details)
VALUES
    (
        v_uid,
        'Ground Booking: ' || v_ground.name || ' (' || p_time_slot || ')',
        v_event_ts,
        'training',
        jsonb_build_object(
            'venue_id',
            p_ground_id,
            'slot',
            p_time_slot,
            'duration_minutes',
            v_duration,
            'ground_name',
            v_ground.name,
            'booking_id',
            v_booking_id
        )
    );EXCEPTION WHEN OTHERS THEN NULL;END;ELSE PERFORM private.notify(
        v_ground.owner_id,
        'ground_booking_requested',
        'New booking request',
        'A player requested ' || v_ground.name || ' on ' || p_date :: text || ' at ' || p_time_slot || ' (' || v_duration || ' min).',
        jsonb_build_object(
            'booking_id',
            v_booking_id,
            'ground_id',
            p_ground_id,
            'amount_npr',
            v_amount
        )
    );END IF;PERFORM private.audit(
        'ground_booking_create',
        'ground_booking',
        v_booking_id :: text,
        jsonb_build_object(
            'ground_id',
            p_ground_id,
            'status',
            v_status,
            'payment_status',
            v_payment_status,
            'duration_minutes',
            v_duration,
            'amount_npr',
            v_amount
        )
    );RETURN v_booking_id;END;$ $;REVOKE ALL ON FUNCTION public.book_ground(uuid, date, text, text)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.book_ground(uuid, date, text, text) TO authenticated;-- =====================================================================
    -- 5b. AVAILABILITY & AUTOMATIC SLOT GENERATION RPCs
    -- =====================================================================
    -- Update get_booked_slots to reflect ALL active holds (pending_owner_approval,
    -- awaiting_payment, confirmed) for verified grounds only.
    CREATE
    OR REPLACE FUNCTION public.get_booked_slots(p_venue_id uuid, p_date date) RETURNS TABLE (time_slot text) LANGUAGE sql STABLE SECURITY DEFINER
SET
    search_path = '' AS $ $
SELECT
    b.time_slot
FROM
    public.ground_bookings b
    JOIN public.grounds g ON g.id = b.venue_id
WHERE
    b.venue_id = p_venue_id
    AND b.date = p_date
    AND COALESCE(g.verified, false) = true
    AND p_date >= (now() AT TIME ZONE 'Asia/Kathmandu') :: date
    AND p_date <= (now() AT TIME ZONE 'Asia/Kathmandu') :: date + 90
    AND b.status IN (
        'pending_owner_approval',
        'awaiting_payment',
        'confirmed'
    )
ORDER BY
    b.start_time NULLS LAST,
    b.time_slot;$ $;REVOKE ALL ON FUNCTION public.get_booked_slots(uuid, date)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.get_booked_slots(uuid, date) TO authenticated,
    anon;-- Generates slots automatically from the ground's (opening_time, closing_time,
    -- slot_duration_minutes) and marks each slot unavailable if ANY active booking
    -- overlaps its [start_time, end_time) range (or matches the exact time_slot).
    -- Enforces verified = true and Kathmandu [today, today+90] date policy.
    CREATE
    OR REPLACE FUNCTION public.get_ground_available_slots(p_ground_id uuid, p_date date) RETURNS TABLE (
        time_slot text,
        start_time time,
        end_time time,
        duration_minutes integer,
        amount_npr numeric(10, 2),
        currency text,
        is_available boolean
    ) LANGUAGE plpgsql STABLE SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_ground RECORD;v_today_npt date: = (now() AT TIME ZONE 'Asia/Kathmandu') :: date;v_open_mins integer;v_close_mins integer;v_dur integer;v_cur integer;v_slot_start time;v_slot_end time;v_slot_text text;v_amount numeric(10, 2);v_overlap boolean;BEGIN IF p_ground_id IS NULL
    OR p_date IS NULL THEN RETURN;END IF;IF p_date < v_today_npt
    OR p_date > v_today_npt + 90 THEN RETURN;END IF;
SELECT
    id,
    verified,
    is_paid,
    ownership_type,
    owner_id,
    hourly_rate_npr,
    COALESCE(slot_duration_minutes, 60) AS slot_duration_minutes,
    COALESCE(opening_time, '06:00' :: time) AS opening_time,
    COALESCE(closing_time, '21:00' :: time) AS closing_time INTO v_ground
FROM
    public.grounds
WHERE
    id = p_ground_id;IF NOT FOUND
    OR NOT COALESCE(v_ground.verified, false) THEN RETURN;END IF;-- Paid grounds must have verified private ownership and valid pricing.
    IF COALESCE(v_ground.is_paid, false)
    AND (
        v_ground.ownership_type IS DISTINCT
        FROM
            'private'
            OR v_ground.owner_id IS NULL
            OR v_ground.hourly_rate_npr IS NULL
            OR v_ground.hourly_rate_npr <= 0
    ) THEN RETURN;END IF;-- Free grounds must have consistent public ownership and no paid rate.
    IF NOT COALESCE(v_ground.is_paid, false)
    AND (
        COALESCE(v_ground.ownership_type, 'public') <> 'public'
        OR v_ground.hourly_rate_npr IS NOT NULL
    ) THEN RETURN;END IF;v_dur: = v_ground.slot_duration_minutes;v_open_mins: = (
        EXTRACT(
            HOUR
            FROM
                v_ground.opening_time
        ) :: int * 60
    ) + EXTRACT(
        MINUTE
        FROM
            v_ground.opening_time
    ) :: int;v_close_mins: = (
        EXTRACT(
            HOUR
            FROM
                v_ground.closing_time
        ) :: int * 60
    ) + EXTRACT(
        MINUTE
        FROM
            v_ground.closing_time
    ) :: int;v_amount: = CASE WHEN COALESCE(v_ground.is_paid, false)
    AND v_ground.hourly_rate_npr IS NOT NULL
    AND v_ground.hourly_rate_npr > 0 THEN round(
        (
            v_ground.hourly_rate_npr :: numeric * v_dur :: numeric
        ) / 60.0,
        2
    ) ELSE 0 END;v_cur: = v_open_mins;WHILE v_cur + v_dur <= v_close_mins LOOP v_slot_start: = make_time(v_cur / 60, v_cur % 60, 0);v_slot_end: = v_slot_start + make_interval(mins = > v_dur);v_slot_text: = to_char(v_slot_start, 'HH24:MI');
SELECT
    EXISTS (
        SELECT
            1
        FROM
            public.ground_bookings b
        WHERE
            b.venue_id = p_ground_id
            AND b.date = p_date
            AND b.status IN (
                'pending_owner_approval',
                'awaiting_payment',
                'confirmed'
            )
            AND (
                (
                    b.start_time IS NOT NULL
                    AND b.end_time IS NOT NULL
                    AND private.slot_minute_range(b.start_time, b.end_time) & & private.slot_minute_range(v_slot_start, v_slot_end)
                )
                OR (
                    b.start_time IS NULL
                    AND b.time_slot = v_slot_text
                )
            )
    ) INTO v_overlap;time_slot: = v_slot_text;start_time: = v_slot_start;end_time: = v_slot_end;duration_minutes: = v_dur;amount_npr: = v_amount;currency: = 'NPR';is_available: = NOT v_overlap;RETURN NEXT;v_cur: = v_cur + v_dur;END LOOP;END;$ $;REVOKE ALL ON FUNCTION public.get_ground_available_slots(uuid, date)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.get_ground_available_slots(uuid, date) TO authenticated,
    anon;-- =====================================================================
    -- 6. OWNERSHIP CLAIM & ADMIN REVIEW RPCs (NO direct owner_id assignment)
    -- =====================================================================
    CREATE
    OR REPLACE FUNCTION public.request_ground_ownership_claim(
        p_ground_id uuid,
        p_evidence_note text DEFAULT NULL
    ) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user(true);v_owner uuid;v_claim_id uuid;BEGIN IF p_ground_id IS NULL THEN PERFORM private.fail('validation', 400);END IF;PERFORM private.rate_limit(
        'request_ground_ownership_claim',
        5,
        interval '1 day'
    );
SELECT
    owner_id INTO v_owner
FROM
    public.grounds
WHERE
    id = p_ground_id FOR SHARE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;IF v_owner IS NOT NULL THEN PERFORM private.fail('conflict', 409);END IF;BEGIN
INSERT INTO
    public.ground_ownership_claims (ground_id, claimant_id, evidence_note, status)
VALUES
    (
        p_ground_id,
        v_uid,
        NULLIF(btrim(p_evidence_note), ''),
        'pending'
    ) RETURNING id INTO v_claim_id;EXCEPTION WHEN unique_violation THEN PERFORM private.fail('conflict', 409);END;PERFORM private.audit(
        'ground_ownership_claim_create',
        'ground_ownership_claim',
        v_claim_id :: text,
        jsonb_build_object('ground_id', p_ground_id)
    );RETURN v_claim_id;END;$ $;REVOKE ALL ON FUNCTION public.request_ground_ownership_claim(uuid, text)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.request_ground_ownership_claim(uuid, text) TO authenticated;CREATE
    OR REPLACE FUNCTION public.admin_review_ground_ownership_claim(
        p_claim_id uuid,
        p_decision text,
        p_reason text DEFAULT NULL
    ) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_admin uuid: = private.require_admin();v_claim public.ground_ownership_claims % rowtype;v_ground_id uuid;v_next text;v_ground_name text;v_current_owner uuid;BEGIN IF p_claim_id IS NULL
    OR p_decision IS NULL
    OR p_decision NOT IN ('approve', 'reject') THEN PERFORM private.fail('validation', 400);-- Read ground_id first without locking the claim.
SELECT
    ground_id INTO v_ground_id
FROM
    public.ground_ownership_claims
WHERE
    id = p_claim_id;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;-- Lock ground first.
SELECT
    name,
    owner_id INTO v_ground_name,
    v_current_owner
FROM
    public.grounds
WHERE
    id = v_ground_id FOR
UPDATE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;-- Lock claim after acquiring ground lock.
SELECT
    * INTO v_claim
FROM
    public.ground_ownership_claims
WHERE
    id = p_claim_id FOR
UPDATE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;IF v_claim.ground_id IS DISTINCT
FROM
    v_ground_id
    OR v_claim.status <> 'pending' THEN PERFORM private.fail('conflict', 409);END IF;v_next: = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END;IF v_next = 'approved' THEN IF v_current_owner IS NOT NULL THEN PERFORM private.fail('conflict', 409);END IF;
UPDATE
    public.grounds
SET
    owner_id = v_claim.claimant_id
WHERE
    id = v_claim.ground_id
    AND owner_id IS NULL;IF NOT FOUND THEN PERFORM private.fail('conflict', 409);END IF;END IF;
UPDATE
    public.ground_ownership_claims
SET
    status = v_next,
    reviewed_by = v_admin,
    review_note = NULLIF(btrim(p_reason), ''),
    reviewed_at = now()
WHERE
    id = p_claim_id;IF v_next = 'approved' THEN -- Auto-reject competing pending claims for the same ground
UPDATE
    public.ground_ownership_claims
SET
    status = 'rejected',
    reviewed_by = v_admin,
    review_note = 'Another ownership claim was approved.',
    reviewed_at = now()
WHERE
    ground_id = v_claim.ground_id
    AND id <> p_claim_id
    AND status = 'pending';END IF;PERFORM private.notify(
        v_claim.claimant_id,
        'ground_ownership_' || v_next,
        'Ground ownership claim ' || v_next,
        'Your ownership claim for ' || COALESCE(v_ground_name, 'the ground') || ' was ' || v_next || '.',
        jsonb_build_object(
            'claim_id',
            p_claim_id,
            'ground_id',
            v_claim.ground_id,
            'status',
            v_next
        )
    );PERFORM private.audit(
        'ground_ownership_claim_' || p_decision,
        'ground_ownership_claim',
        p_claim_id :: text,
        jsonb_build_object(
            'ground_id',
            v_claim.ground_id,
            'claimant_id',
            v_claim.claimant_id
        )
    );RETURN v_next;END;$ $;REVOKE ALL ON FUNCTION public.admin_review_ground_ownership_claim(uuid, text, text)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.admin_review_ground_ownership_claim(uuid, text, text) TO authenticated;CREATE
    OR REPLACE FUNCTION public.list_my_ownership_claims() RETURNS TABLE (
        id uuid,
        ground_id uuid,
        ground_name text,
        status text,
        evidence_note text,
        review_note text,
        created_at timestamptz
    ) LANGUAGE plpgsql STABLE SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user();BEGIN RETURN QUERY
SELECT
    c.id,
    c.ground_id,
    g.name AS ground_name,
    c.status,
    c.evidence_note,
    c.review_note,
    c.created_at
FROM
    public.ground_ownership_claims c
    JOIN public.grounds g ON g.id = c.ground_id
WHERE
    c.claimant_id = v_uid
ORDER BY
    c.created_at DESC
LIMIT
    50;END;$ $;REVOKE ALL ON FUNCTION public.list_my_ownership_claims()
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.list_my_ownership_claims() TO authenticated;-- =====================================================================
    -- 7. GROUND OWNER PORTAL RPCs
    -- =====================================================================
    DROP FUNCTION IF EXISTS public.list_my_owned_grounds();CREATE
    OR REPLACE FUNCTION public.list_my_owned_grounds() RETURNS TABLE (
        id uuid,
        name text,
        area_label text,
        verified boolean,
        verification_requested_at timestamptz,
        is_paid boolean,
        ownership_type text,
        hourly_rate_npr integer,
        slot_duration_minutes integer,
        opening_time time,
        closing_time time,
        owner_id uuid,
        pending_count bigint,
        awaiting_payment_count bigint,
        confirmed_count bigint
    ) LANGUAGE plpgsql STABLE SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user();v_is_admin boolean: = private.is_platform_admin();v_today_npt date: = (now() AT TIME ZONE 'Asia/Kathmandu') :: date;BEGIN RETURN QUERY
SELECT
    g.id,
    g.name,
    g.area_label,
    COALESCE(g.verified, false) AS verified,
    g.verification_requested_at,
    COALESCE(g.is_paid, false) AS is_paid,
    COALESCE(g.ownership_type, 'public') AS ownership_type,
    g.hourly_rate_npr,
    COALESCE(g.slot_duration_minutes, 60) AS slot_duration_minutes,
    COALESCE(g.opening_time, '06:00' :: time) AS opening_time,
    COALESCE(g.closing_time, '21:00' :: time) AS closing_time,
    g.owner_id,
    (
        SELECT
            count(*)
        FROM
            public.ground_bookings b
        WHERE
            b.venue_id = g.id
            AND b.status = 'pending_owner_approval'
    ) AS pending_count,
    (
        SELECT
            count(*)
        FROM
            public.ground_bookings b
        WHERE
            b.venue_id = g.id
            AND b.status = 'awaiting_payment'
    ) AS awaiting_payment_count,
    (
        SELECT
            count(*)
        FROM
            public.ground_bookings b
        WHERE
            b.venue_id = g.id
            AND b.status = 'confirmed'
            AND b.date >= v_today_npt
    ) AS confirmed_count
FROM
    public.grounds g
WHERE
    g.owner_id = v_uid
    OR v_is_admin
ORDER BY
    g.name ASC;END;$ $;REVOKE ALL ON FUNCTION public.list_my_owned_grounds()
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.list_my_owned_grounds() TO authenticated;DROP FUNCTION IF EXISTS public.owner_update_ground_pricing(uuid, boolean, text, integer);CREATE
    OR REPLACE FUNCTION public.owner_update_ground_pricing(
        p_ground_id uuid,
        p_is_paid boolean,
        p_ownership_type text DEFAULT NULL,
        p_hourly_rate_npr integer DEFAULT NULL,
        p_slot_duration_minutes integer DEFAULT NULL,
        p_opening_time time DEFAULT NULL,
        p_closing_time time DEFAULT NULL
    ) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user(true);v_ground RECORD;v_is_paid boolean: = COALESCE(p_is_paid, false);v_ownership text: = COALESCE(
        NULLIF(btrim(p_ownership_type), ''),
        CASE WHEN v_is_paid THEN 'private' ELSE 'public' END
    );v_rate integer: = CASE WHEN v_is_paid THEN p_hourly_rate_npr ELSE NULL END;v_duration integer;v_open time;v_close time;v_today_npt date: = (now() AT TIME ZONE 'Asia/Kathmandu') :: date;v_open_mins integer;v_close_mins integer;v_schedule_changed boolean;BEGIN IF p_ground_id IS NULL THEN PERFORM private.fail('validation', 400);END IF;IF v_ownership NOT IN ('public', 'private') THEN PERFORM private.fail('invalid_ownership_type', 400);END IF;-- Enforce strict consistency between is_paid and ownership_type
    IF v_is_paid
    AND v_ownership <> 'private' THEN PERFORM private.fail('inconsistent_ground_config', 400);END IF;IF NOT v_is_paid THEN v_ownership: = 'public';END IF;-- Paid grounds require a mandatory positive hourly rate
    IF v_is_paid
    AND (
        v_rate IS NULL
        OR v_rate <= 0
        OR v_rate > 100000
    ) THEN PERFORM private.fail('invalid_hourly_rate', 400);END IF;IF p_slot_duration_minutes IS NOT NULL
    AND (
        p_slot_duration_minutes < 30
        OR p_slot_duration_minutes > 240
        OR p_slot_duration_minutes % 15 <> 0
    ) THEN PERFORM private.fail('invalid_slot_duration', 400);END IF;
SELECT
    owner_id,
    slot_duration_minutes,
    opening_time,
    closing_time INTO v_ground
FROM
    public.grounds
WHERE
    id = p_ground_id FOR
UPDATE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;IF v_ground.owner_id IS DISTINCT
FROM
    v_uid
    AND NOT private.is_platform_admin() THEN PERFORM private.fail('forbidden', 403);END IF;v_duration: = COALESCE(
        p_slot_duration_minutes,
        v_ground.slot_duration_minutes,
        60
    );v_open: = COALESCE(
        p_opening_time,
        v_ground.opening_time,
        '06:00' :: time
    );v_close: = COALESCE(
        p_closing_time,
        v_ground.closing_time,
        '21:00' :: time
    );IF v_close <= v_open THEN PERFORM private.fail('invalid_operating_hours', 400);END IF;v_schedule_changed: = (
        v_duration IS DISTINCT
        FROM
            COALESCE(v_ground.slot_duration_minutes, 60)
            OR v_open IS DISTINCT
        FROM
            COALESCE(v_ground.opening_time, '06:00' :: time)
            OR v_close IS DISTINCT
        FROM
            COALESCE(v_ground.closing_time, '21:00' :: time)
    );-- Prevent payment configuration changes while active bookings exist.
    IF EXISTS (
        SELECT
            1
        FROM
            public.ground_bookings b
        WHERE
            b.venue_id = p_ground_id
            AND b.date >= v_today_npt
            AND b.status IN (
                'pending_owner_approval',
                'awaiting_payment',
                'confirmed'
            )
    )
    AND (
        v_is_paid IS DISTINCT
        FROM
            COALESCE(v_ground.is_paid, false)
            OR v_ownership IS DISTINCT
        FROM
            COALESCE(v_ground.ownership_type, 'public')
            OR v_rate IS DISTINCT
        FROM
            v_ground.hourly_rate_npr
    ) THEN PERFORM private.fail('pricing_change_with_active_bookings', 409);END IF;-- Block schedule changes that would conflict with existing future active bookings
    IF v_schedule_changed THEN v_open_mins: = (
        EXTRACT(
            HOUR
            FROM
                v_open
        ) :: int * 60
    ) + EXTRACT(
        MINUTE
        FROM
            v_open
    ) :: int;v_close_mins: = (
        EXTRACT(
            HOUR
            FROM
                v_close
        ) :: int * 60
    ) + EXTRACT(
        MINUTE
        FROM
            v_close
    ) :: int;IF EXISTS (
        SELECT
            1
        FROM
            public.ground_bookings b
        WHERE
            b.venue_id = p_ground_id
            AND b.date >= v_today_npt
            AND b.status IN (
                'pending_owner_approval',
                'awaiting_payment',
                'confirmed'
            )
            AND (
                (
                    b.start_time IS NOT NULL
                    AND b.end_time IS NOT NULL
                    AND (
                        b.start_time < v_open
                        OR b.end_time > v_close
                        OR COALESCE(b.duration_minutes, v_duration) <> v_duration
                        OR (
                            (
                                (
                                    EXTRACT(
                                        HOUR
                                        FROM
                                            b.start_time
                                    ) :: int * 60
                                ) + EXTRACT(
                                    MINUTE
                                    FROM
                                        b.start_time
                                ) :: int - v_open_mins
                            ) % v_duration
                        ) <> 0
                    )
                )
                OR (
                    b.start_time IS NULL
                    AND b.time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$'
                    AND (
                        (
                            (
                                EXTRACT(
                                    HOUR
                                    FROM
                                        b.time_slot :: time
                                ) :: int * 60
                            ) + EXTRACT(
                                MINUTE
                                FROM
                                    b.time_slot :: time
                            ) :: int
                        ) < v_open_mins
                        OR (
                            (
                                EXTRACT(
                                    HOUR
                                    FROM
                                        b.time_slot :: time
                                ) :: int * 60
                            ) + EXTRACT(
                                MINUTE
                                FROM
                                    b.time_slot :: time
                            ) :: int + v_duration
                        ) > v_close_mins
                        OR (
                            (
                                (
                                    EXTRACT(
                                        HOUR
                                        FROM
                                            b.time_slot :: time
                                    ) :: int * 60
                                ) + EXTRACT(
                                    MINUTE
                                    FROM
                                        b.time_slot :: time
                                ) :: int - v_open_mins
                            ) % v_duration
                        ) <> 0
                    )
                )
            )
    ) THEN PERFORM private.fail('schedule_conflict_with_active_bookings', 409);END IF;END IF;
UPDATE
    public.grounds
SET
    is_paid = v_is_paid,
    ownership_type = v_ownership,
    hourly_rate_npr = v_rate,
    slot_duration_minutes = v_duration,
    opening_time = v_open,
    closing_time = v_close
WHERE
    id = p_ground_id;PERFORM private.audit(
        'ground_owner_pricing_update',
        'ground',
        p_ground_id :: text,
        jsonb_build_object(
            'is_paid',
            v_is_paid,
            'ownership_type',
            v_ownership,
            'hourly_rate_npr',
            v_rate,
            'slot_duration_minutes',
            v_duration,
            'opening_time',
            v_open,
            'closing_time',
            v_close
        )
    );END;$ $;REVOKE ALL ON FUNCTION public.owner_update_ground_pricing(
        uuid,
        boolean,
        text,
        integer,
        integer,
        time,
        time
    )
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.owner_update_ground_pricing(
        uuid,
        boolean,
        text,
        integer,
        integer,
        time,
        time
    ) TO authenticated;CREATE
    OR REPLACE FUNCTION public.owner_request_ground_verification(p_ground_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user(true);v_owner uuid;v_verified boolean;BEGIN IF p_ground_id IS NULL THEN PERFORM private.fail('validation', 400);END IF;PERFORM private.rate_limit(
        'owner_request_ground_verification',
        5,
        interval '1 day'
    );
SELECT
    owner_id,
    COALESCE(verified, false) INTO v_owner,
    v_verified
FROM
    public.grounds
WHERE
    id = p_ground_id FOR
UPDATE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;IF v_owner IS DISTINCT
FROM
    v_uid
    AND NOT private.is_platform_admin() THEN PERFORM private.fail('forbidden', 403);END IF;IF v_verified THEN RETURN;END IF;
UPDATE
    public.grounds
SET
    verification_requested_at = now()
WHERE
    id = p_ground_id;PERFORM private.audit(
        'ground_verification_request',
        'ground',
        p_ground_id :: text,
        jsonb_build_object('owner_id', v_uid)
    );END;$ $;REVOKE ALL ON FUNCTION public.owner_request_ground_verification(uuid)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.owner_request_ground_verification(uuid) TO authenticated;DROP FUNCTION IF EXISTS public.list_owner_ground_bookings(uuid, text);CREATE
    OR REPLACE FUNCTION public.list_owner_ground_bookings(
        p_ground_id uuid DEFAULT NULL,
        p_status text DEFAULT 'all'
    ) RETURNS TABLE (
        id uuid,
        ground_id uuid,
        ground_name text,
        user_id uuid,
        booker_name text,
        date date,
        time_slot text,
        start_time time,
        end_time time,
        duration_minutes integer,
        hourly_rate_snapshot_npr integer,
        amount_npr numeric(10, 2),
        currency text,
        status text,
        payment_status text,
        payment_expires_at timestamptz,
        paid_booking boolean,
        notes text,
        owner_note text,
        created_at timestamptz
    ) LANGUAGE plpgsql STABLE SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user();v_is_admin boolean: = private.is_platform_admin();BEGIN RETURN QUERY
SELECT
    b.id,
    g.id AS ground_id,
    g.name AS ground_name,
    b.user_id,
    COALESCE(p.display_name, 'Player') AS booker_name,
    b.date,
    b.time_slot,
    b.start_time,
    b.end_time,
    b.duration_minutes,
    b.hourly_rate_snapshot_npr,
    b.amount_npr,
    COALESCE(b.currency, 'NPR') AS currency,
    b.status,
    b.payment_status,
    b.payment_expires_at,
    COALESCE(b.paid_booking, false) AS paid_booking,
    b.notes,
    b.owner_note,
    b.created_at
FROM
    public.ground_bookings b
    JOIN public.grounds g ON g.id = b.venue_id
    LEFT JOIN public.profiles p ON p.id = b.user_id
WHERE
    (
        g.owner_id = v_uid
        OR v_is_admin
    )
    AND (
        p_ground_id IS NULL
        OR g.id = p_ground_id
    )
    AND (
        p_status = 'all'
        OR p_status IS NULL
        OR b.status = p_status
    )
ORDER BY
    b.date ASC,
    b.start_time NULLS LAST,
    b.time_slot ASC
LIMIT
    200;END;$ $;REVOKE ALL ON FUNCTION public.list_owner_ground_bookings(uuid, text)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.list_owner_ground_bookings(uuid, text) TO authenticated;-- Private/paid approval moves booking to awaiting_payment (NOT confirmed!)
    CREATE
    OR REPLACE FUNCTION public.owner_decide_ground_booking(
        p_booking_id uuid,
        p_decision text,
        p_reason text DEFAULT NULL
    ) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_uid uuid: = private.require_user(true);v_is_admin boolean: = private.is_platform_admin();v_booking public.ground_bookings % rowtype;v_ground_name text;v_ground_owner uuid;v_next text;v_clean_reason text: = private.v_opt_text(p_reason, 200);BEGIN IF p_booking_id IS NULL
    OR p_decision IS NULL
    OR p_decision NOT IN ('approve', 'reject') THEN PERFORM private.fail('validation', 400);END IF;
SELECT
    * INTO v_booking
FROM
    public.ground_bookings
WHERE
    id = p_booking_id FOR
UPDATE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;
SELECT
    name,
    owner_id INTO v_ground_name,
    v_ground_owner
FROM
    public.grounds
WHERE
    id = v_booking.venue_id;IF v_ground_owner IS DISTINCT
FROM
    v_uid
    AND NOT v_is_admin THEN PERFORM private.fail('forbidden', 403);END IF;IF v_booking.status NOT IN ('pending_owner_approval', 'awaiting_payment') THEN PERFORM private.fail('conflict', 409);END IF;IF p_decision = 'approve' THEN IF v_booking.status <> 'pending_owner_approval' THEN PERFORM private.fail('conflict', 409);END IF;v_next: = 'awaiting_payment';
UPDATE
    public.ground_bookings
SET
    status = 'awaiting_payment',
    payment_status = 'pending',
    approved_at = now(),
    payment_expires_at = now() + interval '24 hours',
    owner_note = COALESCE(v_clean_reason, owner_note)
WHERE
    id = p_booking_id;ELSE v_next: = 'rejected';
UPDATE
    public.ground_bookings
SET
    status = 'rejected',
    payment_status = CASE WHEN payment_status IN ('pending', 'unpaid') THEN 'expired' ELSE payment_status END,
    payment_expires_at = NULL,
    owner_note = COALESCE(v_clean_reason, owner_note)
WHERE
    id = p_booking_id;END IF;PERFORM private.notify(
        v_booking.user_id,
        'ground_booking_' || v_next,
        CASE WHEN v_next = 'awaiting_payment' THEN 'Booking approved — payment required' ELSE 'Booking rejected' END,
        COALESCE(v_ground_name, 'Ground') || ' (' || v_booking.date :: text || ' ' || v_booking.time_slot || '): ' || CASE WHEN v_next = 'awaiting_payment' THEN 'Complete payment within 24 hours to confirm your slot.' ELSE 'Request was rejected and the slot has been released.' END,
        jsonb_build_object(
            'booking_id',
            p_booking_id,
            'ground_id',
            v_booking.venue_id,
            'status',
            v_next
        )
    );PERFORM private.audit(
        'ground_booking_' || p_decision,
        'ground_booking',
        p_booking_id :: text,
        jsonb_build_object(
            'ground_id',
            v_booking.venue_id,
            'status',
            v_next
        )
    );RETURN v_next;END;$ $;REVOKE ALL ON FUNCTION public.owner_decide_ground_booking(uuid, text, text)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.owner_decide_ground_booking(uuid, text, text) TO authenticated;-- =====================================================================
    -- 8. SERVER-ONLY PAYMENT VERIFICATION & EXPIRY (service_role only)
    -- =====================================================================
    DROP FUNCTION IF EXISTS public.verify_ground_booking_payment(uuid, text, text, numeric, jsonb);CREATE
    OR REPLACE FUNCTION public.verify_ground_booking_payment(
        p_booking_id uuid,
        p_provider text,
        p_external_ref text,
        p_amount_npr numeric,
        p_raw_meta jsonb DEFAULT '{}' :: jsonb,
        p_currency text DEFAULT 'NPR'
    ) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_booking public.ground_bookings % rowtype;v_ground RECORD;v_existing public.ground_payment_transactions % rowtype;v_provider text: = lower(btrim(COALESCE(p_provider, '')));v_ref text: = btrim(COALESCE(p_external_ref, ''));v_currency text: = upper(btrim(COALESCE(p_currency, 'NPR')));v_amount numeric(10, 2);v_expected_amount numeric(10, 2);v_meta jsonb;v_event_ts timestamptz;BEGIN IF p_booking_id IS NULL
    OR char_length(v_provider) < 2
    OR char_length(v_provider) > 40
    OR char_length(v_ref) < 3
    OR char_length(v_ref) > 128
    OR p_amount_npr IS NULL
    OR p_amount_npr <= 0
    OR v_currency <> 'NPR' THEN PERFORM private.fail('validation', 400);END IF;v_amount: = round(p_amount_npr, 2);v_meta: = CASE WHEN p_raw_meta IS NOT NULL
    AND jsonb_typeof(p_raw_meta) = 'object'
    AND octet_length(p_raw_meta :: text) <= 4096 THEN p_raw_meta ELSE '{}' :: jsonb END;-- Lock booking row first to serialize concurrent verifications & expiry checks
SELECT
    * INTO v_booking
FROM
    public.ground_bookings
WHERE
    id = p_booking_id FOR
UPDATE;IF NOT FOUND THEN PERFORM private.fail('not_found', 404);END IF;
SELECT
    name,
    hourly_rate_npr,
    COALESCE(slot_duration_minutes, 60) AS slot_duration_minutes INTO v_ground
FROM
    public.grounds
WHERE
    id = v_booking.venue_id;-- Deterministic idempotency + cross-booking duplicate reference check
SELECT
    * INTO v_existing
FROM
    public.ground_payment_transactions
WHERE
    provider = v_provider
    AND external_ref = v_ref FOR
UPDATE;IF FOUND THEN IF v_existing.booking_id = p_booking_id
    AND v_existing.user_id = v_booking.user_id
    AND round(v_existing.amount_npr, 2) = v_amount
    AND v_existing.currency = v_currency THEN -- Status-aware idempotency: surface unresolved reconciliation or failure states explicitly
    IF v_existing.status = 'needs_reconciliation' THEN RETURN 'needs_reconciliation';ELSIF v_existing.status = 'failed' THEN RETURN 'failed';ELSIF v_existing.status = 'verified' THEN RETURN 'already_processed';END IF;RETURN v_existing.status;END IF;RETURN 'reference_conflict';END IF;-- Server-side expected amount calculation (never trust webhook amount alone)
    v_expected_amount: = v_booking.amount_npr;IF v_expected_amount IS NULL
    AND v_ground.hourly_rate_npr IS NOT NULL THEN v_expected_amount: = round(
        (
            v_ground.hourly_rate_npr :: numeric * COALESCE(
                v_booking.duration_minutes,
                v_ground.slot_duration_minutes,
                60
            ) :: numeric
        ) / 60.0,
        2
    );END IF;-- Reject underpayment / overpayment / missing pricing snapshot without confirming
    IF NOT COALESCE(v_booking.paid_booking, false)
    OR v_expected_amount IS NULL
    OR v_expected_amount <= 0
    OR v_amount <> round(v_expected_amount, 2)
    OR COALESCE(v_booking.currency, 'NPR') <> v_currency THEN BEGIN
INSERT INTO
    public.ground_payment_transactions (
        booking_id,
        user_id,
        provider,
        external_ref,
        amount_npr,
        currency,
        status,
        raw_meta,
        verified_at
    )
VALUES
    (
        p_booking_id,
        v_booking.user_id,
        v_provider,
        v_ref,
        v_amount,
        v_currency,
        'needs_reconciliation',
        v_meta || jsonb_build_object(
            'reconcile_reason',
            'amount_mismatch',
            'expected_amount_npr',
            v_expected_amount
        ),
        NULL
    );EXCEPTION WHEN unique_violation THEN
SELECT
    * INTO v_existing
FROM
    public.ground_payment_transactions
WHERE
    provider = v_provider
    AND external_ref = v_ref;IF FOUND
    AND v_existing.booking_id = p_booking_id
    AND v_existing.user_id = v_booking.user_id
    AND round(v_existing.amount_npr, 2) = v_amount
    AND v_existing.currency = v_currency THEN IF v_existing.status = 'needs_reconciliation' THEN RETURN 'needs_reconciliation';ELSIF v_existing.status = 'verified' THEN RETURN 'already_processed';END IF;RETURN v_existing.status;END IF;RETURN 'reference_conflict';END;RETURN 'amount_mismatch';END IF;-- Check expiry deadline directly inside the RPC (even before cron runs)
    IF v_booking.status = 'awaiting_payment'
    AND (
        v_booking.payment_expires_at IS NULL
        OR v_booking.payment_expires_at < now()
    ) THEN
UPDATE
    public.ground_bookings
SET
    status = 'expired',
    payment_status = 'expired'
WHERE
    id = p_booking_id;v_booking.status: = 'expired';v_booking.payment_status: = 'expired';END IF;
UPDATE
    public.ground_bookings
SET
    status = 'expired',
    payment_status = 'expired'
WHERE
    id = p_booking_id;v_booking.status: = 'expired';v_booking.payment_status: = 'expired';END IF;-- Delayed payment reconciliation if booking is expired/cancelled/rejected/already confirmed
    IF v_booking.status <> 'awaiting_payment' THEN BEGIN
INSERT INTO
    public.ground_payment_transactions (
        booking_id,
        user_id,
        provider,
        external_ref,
        amount_npr,
        currency,
        status,
        raw_meta,
        verified_at
    )
VALUES
    (
        p_booking_id,
        v_booking.user_id,
        v_provider,
        v_ref,
        v_amount,
        v_currency,
        'needs_reconciliation',
        v_meta || jsonb_build_object(
            'reconcile_reason',
            'booking_' || v_booking.status
        ),
        NULL
    );EXCEPTION WHEN unique_violation THEN
SELECT
    * INTO v_existing
FROM
    public.ground_payment_transactions
WHERE
    provider = v_provider
    AND external_ref = v_ref;IF FOUND
    AND v_existing.booking_id = p_booking_id
    AND v_existing.user_id = v_booking.user_id
    AND round(v_existing.amount_npr, 2) = v_amount
    AND v_existing.currency = v_currency THEN IF v_existing.status = 'needs_reconciliation' THEN RETURN 'needs_reconciliation';ELSIF v_existing.status = 'verified' THEN RETURN 'already_processed';END IF;RETURN v_existing.status;END IF;RETURN 'reference_conflict';END;RETURN 'needs_reconciliation';END IF;-- Record verified transaction (race-safe for both duplicate reference & double-payment on same booking)
    BEGIN
INSERT INTO
    public.ground_payment_transactions (
        booking_id,
        user_id,
        provider,
        external_ref,
        amount_npr,
        currency,
        status,
        raw_meta,
        verified_at
    )
VALUES
    (
        p_booking_id,
        v_booking.user_id,
        v_provider,
        v_ref,
        v_amount,
        v_currency,
        'verified',
        v_meta,
        now()
    );EXCEPTION WHEN unique_violation THEN
SELECT
    * INTO v_existing
FROM
    public.ground_payment_transactions
WHERE
    provider = v_provider
    AND external_ref = v_ref;IF FOUND THEN IF v_existing.booking_id = p_booking_id
    AND v_existing.user_id = v_booking.user_id
    AND round(v_existing.amount_npr, 2) = v_amount
    AND v_existing.currency = v_currency THEN IF v_existing.status = 'needs_reconciliation' THEN RETURN 'needs_reconciliation';ELSIF v_existing.status = 'verified' THEN RETURN 'already_processed';END IF;RETURN v_existing.status;END IF;RETURN 'reference_conflict';END IF;-- Different external_ref for a booking that already has a verified payment
INSERT INTO
    public.ground_payment_transactions (
        booking_id,
        user_id,
        provider,
        external_ref,
        amount_npr,
        currency,
        status,
        raw_meta,
        verified_at
    )
VALUES
    (
        p_booking_id,
        v_booking.user_id,
        v_provider,
        v_ref,
        v_amount,
        v_currency,
        'needs_reconciliation',
        v_meta || jsonb_build_object(
            'reconcile_reason',
            'duplicate_payment_for_booking'
        ),
        NULL
    ) ON CONFLICT (provider, external_ref) DO NOTHING;RETURN 'needs_reconciliation';END;
UPDATE
    public.ground_bookings
SET
    status = 'confirmed',
    payment_status = 'paid'
WHERE
    id = p_booking_id;BEGIN v_event_ts: = (
        v_booking.date :: text || ' ' || v_booking.time_slot || ':00'
    ) :: timestamp AT TIME ZONE 'Asia/Kathmandu';
INSERT INTO
    public.calendar_events (user_id, title, date, type, details)
VALUES
    (
        v_booking.user_id,
        'Ground Booking: ' || COALESCE(v_ground.name, 'Ground') || ' (' || v_booking.time_slot || ')',
        v_event_ts,
        'training',
        jsonb_build_object(
            'venue_id',
            v_booking.venue_id,
            'slot',
            v_booking.time_slot,
            'duration_minutes',
            v_booking.duration_minutes,
            'ground_name',
            v_ground.name,
            'booking_id',
            p_booking_id
        )
    );EXCEPTION WHEN OTHERS THEN NULL;END;PERFORM private.notify(
        v_booking.user_id,
        'ground_booking_confirmed',
        'Booking confirmed!',
        'Payment verified for ' || COALESCE(v_ground.name, 'Ground') || ' (' || v_booking.date :: text || ' ' || v_booking.time_slot || ').',
        jsonb_build_object(
            'booking_id',
            p_booking_id,
            'ground_id',
            v_booking.venue_id,
            'status',
            'confirmed'
        )
    );RETURN 'confirmed';END;$ $;REVOKE ALL ON FUNCTION public.verify_ground_booking_payment(uuid, text, text, numeric, jsonb, text)
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.verify_ground_booking_payment(uuid, text, text, numeric, jsonb, text) TO service_role;CREATE
    OR REPLACE FUNCTION public.expire_unpaid_ground_bookings() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET
    search_path = '' AS $ $ DECLARE v_row RECORD;v_count integer: = 0;BEGIN FOR v_row IN
UPDATE
    public.ground_bookings b
SET
    status = 'expired',
    payment_status = 'expired'
WHERE
    b.status = 'awaiting_payment'
    AND (
        b.payment_expires_at IS NULL
        OR b.payment_expires_at < now()
    ) RETURNING b.id,
    b.user_id,
    b.venue_id,
    b.date,
    b.time_slot LOOP v_count: = v_count + 1;PERFORM private.notify(
        v_row.user_id,
        'ground_booking_expired',
        'Booking payment expired',
        'Your booking for ' || v_row.date :: text || ' at ' || v_row.time_slot || ' expired because its payment deadline was missing or had passed. The slot has been released.',
        jsonb_build_object(
            'booking_id',
            v_row.id,
            'ground_id',
            v_row.venue_id,
            'status',
            'expired'
        )
    );END LOOP;RETURN v_count;END;$ $;REVOKE ALL ON FUNCTION public.expire_unpaid_ground_bookings()
FROM
    PUBLIC,
    anon,
    authenticated;GRANT EXECUTE ON FUNCTION public.expire_unpaid_ground_bookings() TO service_role;-- =====================================================================
    -- 9. REALTIME PUBLICATION (idempotent)
    -- =====================================================================
    DO $ $ DECLARE v_table text;BEGIN IF EXISTS (
        SELECT
            1
        FROM
            pg_publication
        WHERE
            pubname = 'supabase_realtime'
    ) THEN FOREACH v_table IN ARRAY ARRAY ['ground_bookings', 'ground_ownership_claims', 'ground_payment_transactions'] LOOP IF NOT EXISTS (
        SELECT
            1
        FROM
            pg_publication_tables
        WHERE
            pubname = 'supabase_realtime'
            AND schemaname = 'public'
            AND tablename = v_table
    ) THEN EXECUTE format(
        'ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',
        v_table
    );END IF;END LOOP;END IF;END $ $;COMMIT;