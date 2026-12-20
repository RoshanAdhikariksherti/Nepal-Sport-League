-- =====================================================================
-- NSL: Pre-deployment Audit for Ground Bookings & Pricing Consistency
-- Run read-only against staging/production BEFORE applying 20261221000003.
-- =====================================================================

-- 1. Paid grounds missing verified owner or positive hourly rate
SELECT id, name, is_paid, ownership_type, owner_id, hourly_rate_npr, verified
  FROM public.grounds
 WHERE is_paid = true
   AND (
     ownership_type <> 'private'
     OR owner_id IS NULL
     OR hourly_rate_npr IS NULL
     OR hourly_rate_npr <= 0
   )
 ORDER BY name;

-- 2. Duplicate exact active bookings on the same (venue_id, date, time_slot)
SELECT venue_id, date, time_slot, count(*) AS active_count, array_agg(id) AS booking_ids
  FROM public.ground_bookings
 WHERE status IN ('pending', 'pending_owner_approval', 'awaiting_payment', 'confirmed')
 GROUP BY venue_id, date, time_slot
HAVING count(*) > 1
 ORDER BY date, time_slot;

-- 3. Active bookings with non-HH:MM legacy time_slot format (will keep start_time NULL)
SELECT id, venue_id, date, time_slot, status
  FROM public.ground_bookings
 WHERE status IN ('pending', 'pending_owner_approval', 'awaiting_payment', 'confirmed')
   AND NOT (time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$')
 ORDER BY date, time_slot;

-- 4. Overlapping active booking ranges using each ground's configured slot_duration_minutes
WITH normalized AS (
  SELECT b.id,
         b.venue_id,
         b.date,
         b.time_slot,
         b.status,
         (EXTRACT(HOUR FROM b.time_slot::time)::int * 60 + EXTRACT(MINUTE FROM b.time_slot::time)::int) AS start_m,
         (EXTRACT(HOUR FROM b.time_slot::time)::int * 60 + EXTRACT(MINUTE FROM b.time_slot::time)::int + COALESCE(g.slot_duration_minutes, 60)) AS end_m
    FROM public.ground_bookings b
    JOIN public.grounds g ON g.id = b.venue_id
   WHERE b.status IN ('pending', 'pending_owner_approval', 'awaiting_payment', 'confirmed')
     AND b.time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$'
)
SELECT a.venue_id, a.date, a.id AS booking_a, a.time_slot AS slot_a, b.id AS booking_b, b.time_slot AS slot_b
  FROM normalized a
  JOIN normalized b
    ON a.venue_id = b.venue_id
   AND a.date = b.date
   AND a.id < b.id
   AND a.start_m < b.end_m
   AND b.start_m < a.end_m
 ORDER BY a.date, a.venue_id, a.start_m;
