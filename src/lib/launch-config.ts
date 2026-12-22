// Launch-time capability flags — single source of truth for features gated off
// for the public launch build. Flip one env var to re-enable once the backing
// service ships; nothing here is a placeholder for unfinished code.

/**
 * Paid ground booking is disabled for launch because no real payment gateway is
 * integrated (audit gap G-02): a paid booking would create a row that implies an
 * un-capturable payment. Set EXPO_PUBLIC_PAYMENTS_ENABLED=true ONLY after
 * eSewa/Khalti capture is live behind the `verify-ground-payment` Edge Function
 * AND the backend launch guard is removed.
 *
 * Free/public ground booking is NEVER gated by this flag.
 */
export const PAYMENTS_ENABLED = process.env.EXPO_PUBLIC_PAYMENTS_ENABLED === 'true';

/** Whether paid ground booking may be initiated from the app. */
export function isPaidBookingEnabled(): boolean {
  return PAYMENTS_ENABLED;
}

export type GroundBookingDecision =
  | { allowed: true }
  | { allowed: false; reason: 'payments_disabled' };

/**
 * Decide whether a ground booking may proceed.
 * - Free/public grounds (isPaid = false) are ALWAYS allowed.
 * - Paid/private grounds are blocked while payments are disabled, so the app never
 *   submits a booking that promises a payment it cannot take.
 */
export function decideGroundBooking(isPaid: boolean): GroundBookingDecision {
  if (isPaid && !PAYMENTS_ENABLED) {
    return { allowed: false, reason: 'payments_disabled' };
  }
  return { allowed: true };
}
