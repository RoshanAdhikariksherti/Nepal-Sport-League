import { fetchBookedSlots, isValidCalendarDate, parseBookedSlotsResponse } from './ground-availability';
import { supabase } from './supabase';

jest.mock('./supabase', () => ({
  supabase: {
    rpc: jest.fn(),
  },
}));

describe('ground-availability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('isValidCalendarDate', () => {
    it('accepts valid YYYY-MM-DD calendar dates including leap years', () => {
      expect(isValidCalendarDate('2026-12-13')).toBe(true);
      expect(isValidCalendarDate('2024-02-29')).toBe(true);
    });

    it('rejects malformed or non-existent calendar dates', () => {
      expect(isValidCalendarDate('')).toBe(false);
      expect(isValidCalendarDate('2026-2-5')).toBe(false);
      expect(isValidCalendarDate('13-12-2026')).toBe(false);
      expect(isValidCalendarDate('2026-02-29')).toBe(false);
      expect(isValidCalendarDate('2026-04-31')).toBe(false);
      expect(isValidCalendarDate('2026-13-01')).toBe(false);
      expect(isValidCalendarDate('2026-00-10')).toBe(false);
      expect(isValidCalendarDate('2026-12-00')).toBe(false);
    });
  });

  describe('parseBookedSlotsResponse', () => {
    it('returns booked time_slot strings for a valid array response', () => {
      const res = parseBookedSlotsResponse(
        [{ time_slot: '00:00' }, { time_slot: '17:00' }, { time_slot: '23:59' }],
        null,
      );
      expect(res).toEqual({ ok: true, bookedSlots: ['00:00', '17:00', '23:59'] });
    });

    it('deduplicates repeated time_slot entries while preserving order', () => {
      const res = parseBookedSlotsResponse(
        [{ time_slot: '17:00' }, { time_slot: '08:00' }, { time_slot: '17:00' }, { time_slot: ' 08:00 ' }],
        null,
      );
      expect(res).toEqual({ ok: true, bookedSlots: ['17:00', '08:00'] });
    });

    it('accepts an empty array when there is no RPC error', () => {
      const res = parseBookedSlotsResponse([], null);
      expect(res).toEqual({ ok: true, bookedSlots: [] });
    });

    it('fails when RPC returns an error even if data is empty', () => {
      const res = parseBookedSlotsResponse([], { message: 'permission denied' });
      expect(res.ok).toBe(false);
    });

    it('fails when data is null or not an array', () => {
      expect(parseBookedSlotsResponse(null, null).ok).toBe(false);
      expect(parseBookedSlotsResponse({ time_slot: '17:00' }, null).ok).toBe(false);
    });

    it('fails when any row is malformed or missing a valid time_slot string', () => {
      expect(parseBookedSlotsResponse([{ time_slot: '17:00' }, { time_slot: '' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: '   ' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: 1700 }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([null], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([['17:00']], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{}], null).ok).toBe(false);
    });

    it('fails when any row has an invalid 24-hour HH:mm time_slot', () => {
      expect(parseBookedSlotsResponse([{ time_slot: '24:00' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: '25:00' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: '17:60' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: '9:00' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: '17:00:00' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: '5pm' }], null).ok).toBe(false);
      expect(parseBookedSlotsResponse([{ time_slot: '17:00' }, { time_slot: 'bad' }], null).ok).toBe(false);
    });
  });

  describe('fetchBookedSlots', () => {
    it('returns an error without calling RPC when venueId is missing', async () => {
      const res = await fetchBookedSlots(undefined, '2026-12-13');
      expect(res.ok).toBe(false);
      expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('returns an error without calling RPC when date is invalid', async () => {
      for (const badDate of ['', '2026-02-29', '2026-04-31', '2026-13-01', '12/13/2026', 'not-a-date']) {
        const res = await fetchBookedSlots('ground-1', badDate);
        expect(res.ok).toBe(false);
      }
      expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('calls get_booked_slots RPC and returns validated deduplicated slots on success', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: [{ time_slot: '06:00' }, { time_slot: '17:00' }, { time_slot: '06:00' }],
        error: null,
      });

      const res = await fetchBookedSlots(' ground-1 ', ' 2024-02-29 ');
      expect(supabase.rpc).toHaveBeenCalledWith('get_booked_slots', {
        p_venue_id: 'ground-1',
        p_date: '2024-02-29',
      });
      expect(res).toEqual({ ok: true, bookedSlots: ['06:00', '17:00'] });
    });

    it('returns failure when get_booked_slots RPC errors or throws', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValueOnce({
        data: null,
        error: { message: 'network error' },
      });
      const errRes = await fetchBookedSlots('ground-1', '2026-12-13');
      expect(errRes.ok).toBe(false);

      (supabase.rpc as jest.Mock).mockRejectedValueOnce(new Error('timeout'));
      const throwRes = await fetchBookedSlots('ground-1', '2026-12-13');
      expect(throwRes.ok).toBe(false);

      (supabase.rpc as jest.Mock).mockRejectedValueOnce('unexpected');
      const nonErrorThrowRes = await fetchBookedSlots('ground-1', '2026-12-13');
      expect(nonErrorThrowRes.ok).toBe(false);
    });
  });
});
