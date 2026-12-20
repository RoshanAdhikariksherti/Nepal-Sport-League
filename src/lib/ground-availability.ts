import { friendlyError } from './errors';
import { supabase } from './supabase';

export type BookedSlotsResult =
  | { ok: true; bookedSlots: string[] }
  | { ok: false; errorMessage: string };

export type AvailableSlot = {
  time_slot: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  amount_npr: number;
  currency: string;
  is_available: boolean;
};

export type AvailableSlotsResult =
  | { ok: true; slots: AvailableSlot[] }
  | { ok: false; errorMessage: string };

const AVAILABILITY_FALLBACK_ERROR = 'Could not verify ground availability. Please try again.';
const INVALID_DATE_ERROR = 'Invalid booking date. Please select a valid date.';
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_SLOT_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 */
export function isValidCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Validates the response from `get_booked_slots` RPC.
 * Fails closed on any RPC error, non-array payload, or malformed row.
 */
export function parseBookedSlotsResponse(data: unknown, error: unknown): BookedSlotsResult {
  if (error) {
    return {
      ok: false,
      errorMessage: friendlyError(error) || AVAILABILITY_FALLBACK_ERROR,
    };
  }

  if (!Array.isArray(data)) {
    return {
      ok: false,
      errorMessage: AVAILABILITY_FALLBACK_ERROR,
    };
  }

  const bookedSlots: string[] = [];
  const seenSlots = new Set<string>();
  for (const row of data) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      return {
        ok: false,
        errorMessage: AVAILABILITY_FALLBACK_ERROR,
      };
    }
    const timeSlot = (row as { time_slot?: unknown }).time_slot;
    if (typeof timeSlot !== 'string') {
      return {
        ok: false,
        errorMessage: AVAILABILITY_FALLBACK_ERROR,
      };
    }
    const normalizedSlot = timeSlot.trim();
    if (!TIME_SLOT_PATTERN.test(normalizedSlot)) {
      return {
        ok: false,
        errorMessage: AVAILABILITY_FALLBACK_ERROR,
      };
    }
    if (!seenSlots.has(normalizedSlot)) {
      seenSlots.add(normalizedSlot);
      bookedSlots.push(normalizedSlot);
    }
  }

  return { ok: true, bookedSlots };
}

/**
 * Loads booked time slots exclusively from `get_booked_slots` RPC.
 * Never falls back to direct `ground_bookings` table queries.
 */
export async function fetchBookedSlots(
  venueId: string | undefined,
  date: string,
): Promise<BookedSlotsResult> {
  const trimmedVenueId = typeof venueId === 'string' ? venueId.trim() : '';
  if (!trimmedVenueId) {
    return {
      ok: false,
      errorMessage: 'Ground information is missing. Unable to check availability.',
    };
  }

  const trimmedDate = typeof date === 'string' ? date.trim() : '';
  if (!isValidCalendarDate(trimmedDate)) {
    return {
      ok: false,
      errorMessage: INVALID_DATE_ERROR,
    };
  }

  try {
    const { data, error } = await supabase.rpc('get_booked_slots', {
      p_venue_id: trimmedVenueId,
      p_date: trimmedDate,
    });
    return parseBookedSlotsResponse(data, error);
  } catch (err) {
    return {
      ok: false,
      errorMessage: friendlyError(err) || AVAILABILITY_FALLBACK_ERROR,
    };
  }
}

function parseClockMinutes(value: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatClockMinutes(totalMinutes: number): string {
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Generates preview slots from owner-configured opening time, closing time, and slot duration.
 * Authoritative availability & pricing always come from the server RPCs.
 */
export function generateGroundSlots(params: {
  openingTime?: string | null;
  closingTime?: string | null;
  slotDurationMinutes?: number | null;
  hourlyRateNpr?: number | null;
  isPaid?: boolean | null;
}): Omit<AvailableSlot, 'is_available'>[] {
  const openMins = parseClockMinutes(params.openingTime ?? '06:00') ?? 360;
  const closeMins = parseClockMinutes(params.closingTime ?? '21:00') ?? 1260;
  const duration =
    typeof params.slotDurationMinutes === 'number' &&
    params.slotDurationMinutes >= 30 &&
    params.slotDurationMinutes <= 240
      ? params.slotDurationMinutes
      : 60;
  if (closeMins <= openMins) return [];

  const isPaid = Boolean(params.isPaid);
  const rate = typeof params.hourlyRateNpr === 'number' && params.hourlyRateNpr > 0 ? params.hourlyRateNpr : 0;
  const amount = isPaid && rate > 0 ? Math.round(((rate * duration) / 60) * 100) / 100 : 0;

  const out: Omit<AvailableSlot, 'is_available'>[] = [];
  for (let cur = openMins; cur + duration <= closeMins; cur += duration) {
    const start = formatClockMinutes(cur);
    const end = formatClockMinutes(cur + duration);
    out.push({
      time_slot: start,
      start_time: start,
      end_time: end,
      duration_minutes: duration,
      amount_npr: amount,
      currency: 'NPR',
    });
  }
  return out;
}

/**
 * Loads server-generated slots (with overlap checks & server-calculated NPR price)
 * exclusively from `get_ground_available_slots` RPC.
 */
export async function fetchAvailableSlots(
  groundId: string | undefined,
  date: string,
): Promise<AvailableSlotsResult> {
  const trimmedGroundId = typeof groundId === 'string' ? groundId.trim() : '';
  if (!trimmedGroundId) {
    return {
      ok: false,
      errorMessage: 'Ground information is missing. Unable to check availability.',
    };
  }

  const trimmedDate = typeof date === 'string' ? date.trim() : '';
  if (!isValidCalendarDate(trimmedDate)) {
    return {
      ok: false,
      errorMessage: INVALID_DATE_ERROR,
    };
  }

  try {
    const { data, error } = await supabase.rpc('get_ground_available_slots', {
      p_ground_id: trimmedGroundId,
      p_date: trimmedDate,
    });
    if (error || !Array.isArray(data)) {
      return {
        ok: false,
        errorMessage: (error ? friendlyError(error) : '') || AVAILABILITY_FALLBACK_ERROR,
      };
    }

    const slots: AvailableSlot[] = [];
    for (const row of data) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        return { ok: false, errorMessage: AVAILABILITY_FALLBACK_ERROR };
      }
      const r = row as Record<string, unknown>;
      const timeSlot = typeof r.time_slot === 'string' ? r.time_slot.trim() : '';
      const startTime = typeof r.start_time === 'string' ? r.start_time.trim().slice(0, 5) : timeSlot;
      const endTime = typeof r.end_time === 'string' ? r.end_time.trim().slice(0, 5) : '';
      const duration = Number(r.duration_minutes);
      const amount = Number(r.amount_npr);
      if (!TIME_SLOT_PATTERN.test(timeSlot) || !TIME_SLOT_PATTERN.test(endTime) || !Number.isFinite(duration) || !Number.isFinite(amount)) {
        return { ok: false, errorMessage: AVAILABILITY_FALLBACK_ERROR };
      }
      slots.push({
        time_slot: timeSlot,
        start_time: startTime,
        end_time: endTime,
        duration_minutes: duration,
        amount_npr: amount,
        currency: typeof r.currency === 'string' ? r.currency : 'NPR',
        is_available: Boolean(r.is_available),
      });
    }
    return { ok: true, slots };
  } catch (err) {
    return {
      ok: false,
      errorMessage: friendlyError(err) || AVAILABILITY_FALLBACK_ERROR,
    };
  }
}
