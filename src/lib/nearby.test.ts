import { calculateDistance, formatDistance, formatTimeUntil, findNearestTournaments } from '@/lib/nearby';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    from: jest.fn(),
  },
}));

describe('nearby utilities', () => {
  describe('calculateDistance', () => {
    it('returns 0 for same coordinates', () => {
      expect(calculateDistance(27.7172, 85.324, 27.7172, 85.324)).toBeCloseTo(0, 5);
    });

    it('calculates distance between Kathmandu and Pokhara', () => {
      // Kathmandu: 27.7172, 85.324
      // Pokhara: 28.2096, 83.9856
      const distance = calculateDistance(27.7172, 85.324, 28.2096, 83.9856);
      expect(distance).toBeGreaterThan(130); // ~150 km
      expect(distance).toBeLessThan(160);
    });

    it('is symmetric', () => {
      const d1 = calculateDistance(27.7172, 85.324, 28.2096, 83.9856);
      const d2 = calculateDistance(28.2096, 83.9856, 27.7172, 85.324);
      expect(d1).toBeCloseTo(d2, 5);
    });
  });

  describe('formatDistance', () => {
    it('formats meters for < 1km', () => {
      expect(formatDistance(0.5)).toBe('500m away');
      expect(formatDistance(0.001)).toBe('1m away');
    });

    it('formats km for >= 1km', () => {
      expect(formatDistance(1)).toBe('1.0km away');
      expect(formatDistance(5.5)).toBe('5.5km away');
      expect(formatDistance(10)).toBe('10.0km away');
    });
  });

  describe('formatTimeUntil', () => {
    const now = new Date();

    it('returns "Started" for past dates', () => {
      const past = new Date(now.getTime() - 1000).toISOString();
      expect(formatTimeUntil(past)).toBe('Started');
    });

    it('formats hours for < 24h', () => {
      const in2Hours = new Date(now.getTime() + 2 * 60 * 60 * 1000 + 30_000).toISOString();
      expect(formatTimeUntil(in2Hours)).toBe('in 2h');
    });

    it('formats days for < 7 days', () => {
      const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000 + 30_000).toISOString();
      expect(formatTimeUntil(in3Days)).toBe('in 3d');
    });

    it('formats date for >= 7 days', () => {
      const in10Days = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000).toISOString();
      const expected = new Date(in10Days).toLocaleDateString('en-NP', { day: 'numeric', month: 'short' });
      expect(formatTimeUntil(in10Days)).toBe(expected);
    });
  });

  describe('findNearestTournaments', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('returns tournaments sorted by start date when coordinates are omitted', async () => {
      const mockRpc = supabase.rpc as jest.Mock;
      mockRpc.mockImplementation((fn: string) => {
        if (fn === 'list_leagues') {
          return Promise.resolve({
            data: [
              { id: 't1', name: 'Late League', starts_on: '2099-05-10' },
              { id: 't2', name: 'Early League', starts_on: '2099-01-01' },
            ],
            error: null,
          });
        }
        return Promise.resolve({ data: [], error: null });
      });

      const results = await findNearestTournaments(5);
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].data.name).toBe('Early League');
      expect(results[0].distance).toBe(999);
    });

    it('excludes tournaments with no located matches when coordinates are provided', async () => {
      const mockRpc = supabase.rpc as jest.Mock;
      mockRpc.mockImplementation((fn: string) => {
        if (fn === 'list_leagues') {
          return Promise.resolve({
            data: [
              { id: 'located', name: 'Located Cup', starts_on: '2099-01-01' },
              { id: 'unknown', name: 'Unlocated Cup', starts_on: '2099-01-02' },
            ],
            error: null,
          });
        }
        return Promise.resolve({ data: [], error: null });
      });
      const mockFrom = supabase.from as jest.Mock;
      mockFrom.mockReturnValue({
        select: jest.fn().mockReturnValue({
          in: jest.fn().mockReturnValue({
            not: jest.fn().mockReturnValue({
              not: jest.fn().mockResolvedValue({
                data: [{ league_id: 'located', lat: 27.7172, lng: 85.324 }],
              }),
            }),
          }),
        }),
      });

      const results = await findNearestTournaments(27.7172, 85.324, 5);
      expect(results.map((result) => result.data.id)).toEqual(['located']);
    });

    it('calculates geographic distance and sorts by proximity when coordinates are provided', async () => {
      const mockRpc = supabase.rpc as jest.Mock;
      mockRpc.mockImplementation((fn: string) => {
        if (fn === 'list_leagues') {
          return Promise.resolve({
            data: [
              { id: 't-far', name: 'Far Pokhara Cup', starts_on: '2099-01-01' },
              { id: 't-near', name: 'Near KTM Cup', starts_on: '2099-01-05' },
            ],
            error: null,
          });
        }
        return Promise.resolve({ data: [], error: null });
      });

      const mockFrom = supabase.from as jest.Mock;
      mockFrom.mockReturnValue({
        select: jest.fn().mockReturnValue({
          in: jest.fn().mockReturnValue({
            not: jest.fn().mockReturnValue({
              not: jest.fn().mockResolvedValue({
                data: [
                  { league_id: 't-far', lat: 28.2096, lng: 83.9856 }, // Pokhara
                  { league_id: 't-near', lat: 27.7172, lng: 85.324 }, // Kathmandu
                ],
              }),
            }),
          }),
        }),
      });

      // User location in Kathmandu (27.7172, 85.324)
      const results = await findNearestTournaments(27.7172, 85.324, 2);
      expect(results.length).toBe(2);
      expect(results[0].data.id).toBe('t-near');
      expect(results[0].distance).toBeCloseTo(0, 1);
      expect(results[0].distanceLabel).toContain('away');
      expect(results[1].data.id).toBe('t-far');
      expect(results[1].distance).toBeGreaterThan(100);
    });
  });
});