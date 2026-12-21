-- =====================================================================
-- NSL: Pre-deployment Audit for Ground Bookings & Pricing Consistency
-- Run read-only against staging/production BEFORE applying 20261221000003.
-- =====================================================================
-- 1. Existing paid grounds requiring ownership review
SELECT id,
  name,
  is_paid,
  ownership_type,
  hourly_rate_npr,
  verified,
  created_by
FROM public.grounds
WHERE is_paid = true
ORDER BY name;
-- 2. Duplicate exact active bookings on the same (venue_id, date, time_slot)
SELECT venue_id,
  date,
  time_slot,
  count(*) AS active_count,
  array_agg(id) AS booking_ids
FROM public.ground_bookings
WHERE status IN (
    'pending',
    'pending_owner_approval',
    'awaiting_payment',
    'confirmed'
  )
GROUP BY venue_id,
  date,
  time_slot
HAVING count(*) > 1
ORDER BY date,
  time_slot;
-- 3. Active bookings with non-HH:MM legacy time_slot format (will keep start_time NULL)
SELECT id,
  venue_id,
  date,
  time_slot,
  status
FROM public.ground_bookings
WHERE status IN (
    'pending',
    'pending_owner_approval',
    'awaiting_payment',
    'confirmed'
  )
  AND (
    time_slot IS NULL
    OR NOT (time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$')
  )
ORDER BY date,
  time_slot;


-- 4. Legacy active booking overlaps (provisional 60-minute duration)
WITH normalized AS (
  SELECT b.id,
    b.venue_id,
    b.date,
    b.time_slot,
    CASE
      WHEN b.time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$' THEN EXTRACT(
        HOUR
        FROM b.time_slot::time
      )::int * 60 + EXTRACT(
        MINUTE
        FROM b.time_slot::time
      )::int
      ELSE NULL
    END AS start_m
  FROM public.ground_bookings b
  WHERE b.status IN (
      'pending',
      'pending_owner_approval',
      'awaiting_payment',
      'confirmed'
    )
),
ranges AS (
  SELECT *,
    start_m + 60 AS end_m
  FROM normalized
  WHERE start_m IS NOT NULL
)
SELECT a.venue_id,
  a.date,
  a.id AS booking_a,
  a.time_slot AS slot_a,
  b.id AS booking_b,
  b.time_slot AS slot_b
FROM ranges a
  JOIN ranges b ON a.venue_id = b.venue_id
  AND a.date = b.date
  AND a.id < b.id
  AND a.start_m < b.end_m
  AND b.start_m < a.end_m
ORDER BY a.date,
  a.venue_id,
  a.start_m;
-- 5. Legacy bookings crossing midnight (60-minute default)
WITH normalized AS (
  SELECT b.id,
    b.venue_id,
    b.date,
    b.time_slot,
    CASE
      WHEN b.time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$' THEN EXTRACT(
        HOUR
        FROM b.time_slot::time
      )::int * 60 + EXTRACT(
        MINUTE
        FROM b.time_slot::time
      )::int
      ELSE NULL
    END AS start_m
  FROM public.ground_bookings b
  WHERE b.status IN (
      'pending',
      'pending_owner_approval',
      'awaiting_payment',
      'confirmed'
    )
)
SELECT id,
  venue_id,
  date,
  time_slot
FROM normalized
WHERE start_m IS NOT NULL
  AND start_m + 60 > 1440;