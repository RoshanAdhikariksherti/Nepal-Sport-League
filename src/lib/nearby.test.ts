import { calculateDistance, formatDistance, formatTimeUntil } from '@/lib/nearby';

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
});