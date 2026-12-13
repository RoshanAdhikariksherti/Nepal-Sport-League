jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
  getStringAsync: jest.fn(async () => ''),
}));

import {
  calculateBearing,
  formatCoordinates,
  getGroundDirectionsUrl,
  getGroundMapUrl,
  getGroundShareMessage,
  getGroundTrackingSummary,
  isValidCoordinates,
  parseCoordinateString,
} from './ground-location';

describe('ground-location', () => {
  describe('isValidCoordinates', () => {
    it('accepts valid WGS84 coordinates in Nepal', () => {
      expect(isValidCoordinates(27.7172, 85.324)).toBe(true);
      expect(isValidCoordinates(-90, 180)).toBe(true);
    });

    it('rejects out-of-range or non-finite values', () => {
      expect(isValidCoordinates(91, 85)).toBe(false);
      expect(isValidCoordinates(27, -181)).toBe(false);
      expect(isValidCoordinates(Number.NaN, 85)).toBe(false);
      expect(isValidCoordinates('27.7', 85.3)).toBe(false);
    });
  });

  describe('parseCoordinateString', () => {
    it('parses valid lat, lng strings', () => {
      expect(parseCoordinateString('27.70077, 85.30014')).toEqual({
        latitude: 27.70077,
        longitude: 85.30014,
      });
    });

    it('returns null for malformed strings or out-of-range values', () => {
      expect(parseCoordinateString('Kathmandu')).toBeNull();
      expect(parseCoordinateString('100.5, 85.3')).toBeNull();
    });
  });

  describe('URL and message builders', () => {
    const ground = {
      name: 'Dasharath Rangasala',
      area_label: 'Tripureshwor, Kathmandu',
      lat: 27.6949,
      lng: 85.3142,
    };

    it('builds Google Maps view and directions URLs', () => {
      expect(getGroundMapUrl(ground.lat, ground.lng)).toBe(
        'https://www.google.com/maps/search/?api=1&query=27.6949%2C85.3142',
      );
      expect(getGroundDirectionsUrl(ground.lat, ground.lng)).toBe(
        'https://www.google.com/maps/dir/?api=1&destination=27.6949%2C85.3142',
      );
      expect(
        getGroundDirectionsUrl(ground.lat, ground.lng, { latitude: 27.71, longitude: 85.32 }),
      ).toContain('origin=27.71%2C85.32');
    });

    it('formats coordinates and builds share message', () => {
      expect(formatCoordinates(27.6949, 85.3142)).toBe('27.69490, 85.31420');
      const msg = getGroundShareMessage(ground);
      expect(msg).toContain('Dasharath Rangasala');
      expect(msg).toContain('Tripureshwor, Kathmandu');
      expect(msg).toContain('27.69490, 85.31420');
      expect(msg).toContain('https://www.google.com/maps/search/');
      expect(msg).toContain('https://www.google.com/maps/dir/');
    });
  });

  describe('calculateBearing and getGroundTrackingSummary', () => {
    it('calculates cardinal bearing northwards', () => {
      const result = calculateBearing(
        { latitude: 27.6, longitude: 85.3 },
        { latitude: 27.7, longitude: 85.3 },
      );
      expect(result.cardinal).toBe('N');
      expect(result.degrees).toBe(0);
    });

    it('returns distance and cardinal direction to ground', () => {
      const summary = getGroundTrackingSummary(
        { name: 'Chyasal Stadium', lat: 27.674, lng: 85.331 },
        { latitude: 27.674, longitude: 85.321 },
      );
      expect(summary).not.toBeNull();
      expect(summary!.cardinal).toBe('E');
      expect(summary!.distanceKm).toBeGreaterThan(0.5);
      expect(summary!.distanceLabel).toContain('away');
    });
  });
});
