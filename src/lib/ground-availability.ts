import { friendlyError } from './errors';
import { supabase } from './supabase';

export type BookedSlotsResult =
  | { ok: true; bookedSlots: string[] }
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
