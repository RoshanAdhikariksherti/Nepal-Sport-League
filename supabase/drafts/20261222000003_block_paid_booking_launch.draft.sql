-- =============================================================================
-- DRAFT — DO NOT EXECUTE WITHOUT EXPLICIT APPROVAL
-- Audit gap: G-02 (P0) — no real payment gateway; disable paid booking at launch
-- =============================================================================
-- Purpose (defense-in-depth):
--   The client launch guard (src/lib/launch-config.ts, EXPO_PUBLIC_PAYMENTS_ENABLED
--   default false) stops the app from submitting a paid ground booking. This DB
--   guard makes the BACKEND reject new paid bookings too, so a modified client
--   that calls book_ground() directly cannot create a paid transaction while no
--   gateway exists.
--
-- Behaviour:
--   * Free/public bookings insert payment_status = 'not_required'  -> ALLOWED.
--   * Paid bookings insert payment_status = 'unpaid' (per book_ground,
--     20261221000003:9)                                            -> REJECTED while
--     the guard is active.
--   * Owner-approval / server-verify transitions are UPDATEs on existing rows, not
--     INSERTs, so this BEFORE INSERT trigger never touches historical data or the
--     cancel flow.
--   * Guard is active unless the database-level setting nsl.payments_enabled = 'true'.
--     current_setting(..., true) returns NULL when unset -> treated as 'false' -> guard ON.
--
-- Safety:
--   * Additive only: creates a trigger + a guard function. No table/column/index/
--     policy changes. No data deleted or altered. Existing rows are never re-checked
--     (BEFORE INSERT fires only on new rows).
--   * Idempotent: CREATE OR REPLACE FUNCTION + DROP TRIGGER IF EXISTS before CREATE.
--
-- How to apply (ONLY after approval; hosted history is out-of-order — do NOT blanket
-- `supabase db push`):
--   supabase db query --remote --yes --file <this.sql>
--   then record only this version in supabase_migrations.schema_migrations.
--
-- Verify after apply (should be BLOCKED while flag unset/false):
--   -- a paid insert must raise:  "Paid ground booking is disabled during launch"
--   -- a free insert must succeed.
--
-- Re-enable payments (when a real gateway ships — pair with EXPO_PUBLIC_PAYMENTS_ENABLED=true):
--   alter database postgres set nsl.payments_enabled = 'true';
--
-- Rollback:
--   drop trigger if exists reject_paid_booking_launch_guard on public.ground_bookings;
--   drop function if exists public.reject_paid_booking_launch_guard();
-- =============================================================================

create or replace function public.reject_paid_booking_launch_guard()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('nsl.payments_enabled', true), 'false') <> 'true'
     and new.payment_status = 'unpaid'
  then
    raise exception 'Paid ground booking is disabled during launch'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists reject_paid_booking_launch_guard on public.ground_bookings;

create trigger reject_paid_booking_launch_guard
  before insert on public.ground_bookings
  for each row execute function public.reject_paid_booking_launch_guard();
