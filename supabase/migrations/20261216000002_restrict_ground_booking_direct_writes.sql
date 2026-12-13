BEGIN;

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.ground_bookings
FROM authenticated;

DROP POLICY IF EXISTS ground_bookings_insert
ON public.ground_bookings;

DROP POLICY IF EXISTS ground_bookings_update
ON public.ground_bookings;

COMMIT;
