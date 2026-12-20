-- Run once in the Supabase SQL editor after enabling the pg_cron extension.
select cron.schedule('nsl-maintenance', '*/15 * * * *', $$ select public.run_maintenance(); $$);
select cron.schedule('nsl-expire-ground-bookings', '*/5 * * * *', $$ select public.expire_unpaid_ground_bookings(); $$);
